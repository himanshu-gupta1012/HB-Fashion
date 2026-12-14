import mongoose from 'mongoose';
import User, { MAX_SAVED_ADDRESSES } from '../models/User.js';
import {
    ADDRESS_TYPES,
    validateAddressPhone,
    validateCanonicalIndianLocation,
    validateIndianPincodeValue,
    verifyIndianAddressPincode
} from '../utils/addressValidation.js';

const ALLOWED_ADDRESS_FIELDS = new Set([
    'fullName',
    'phone',
    'addressLine',
    'landmark',
    'city',
    'state',
    'pincode',
    'addressType',
    'isDefault'
]);

const ADDRESS_TYPE_MAP = new Map(ADDRESS_TYPES.map((type) => [type.toLowerCase(), type]));

const formatAddressResponse = (address) => ({
    id: address._id,
    fullName: address.fullName,
    phone: address.phone,
    addressLine: address.addressLine,
    landmark: address.landmark ?? '',
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    addressType: address.addressType || 'Home',
    isDefault: Boolean(address.isDefault),
    createdAt: address.createdAt,
    updatedAt: address.updatedAt
});

const formatSortedAddresses = (addresses = []) =>
    [...addresses]
        .sort((a, b) => {
            if (Boolean(a.isDefault) !== Boolean(b.isDefault)) {
                return a.isDefault ? -1 : 1;
            }
            const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bTime - aTime;
        })
        .map(formatAddressResponse);

const validateBodyKeys = (body, { requireNonEmpty = false } = {}) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'Invalid address payload.' };
    }

    const keys = Object.keys(body);
    if (requireNonEmpty && keys.length === 0) {
        return { error: 'Please provide address fields to update.' };
    }

    const unexpectedKeys = keys.filter((key) => !ALLOWED_ADDRESS_FIELDS.has(key));
    if (unexpectedKeys.length > 0) {
        return { error: 'Unexpected fields are not allowed.' };
    }

    return { ok: true, keys };
};

const validateAddressFields = (input, existingAddress = null) => {
    const rawFullName =
        input.fullName !== undefined ? input.fullName : existingAddress?.fullName;
    const fullName = typeof rawFullName === 'string' ? rawFullName.trim() : '';
    if (fullName.length < 2 || fullName.length > 80) {
        return { error: 'Full name must be between 2 and 80 characters' };
    }

    const rawPhone = input.phone !== undefined ? input.phone : existingAddress?.phone;
    const phoneResult = validateAddressPhone(rawPhone);
    if (phoneResult.error) {
        return { error: phoneResult.error };
    }

    const rawAddressLine =
        input.addressLine !== undefined ? input.addressLine : existingAddress?.addressLine;
    const addressLine = typeof rawAddressLine === 'string' ? rawAddressLine.trim() : '';
    if (addressLine.length < 5 || addressLine.length > 300) {
        return { error: 'Address line must be between 5 and 300 characters' };
    }

    let landmark = existingAddress?.landmark ?? '';
    if (input.landmark !== undefined) {
        if (typeof input.landmark !== 'string') {
            return { error: 'Landmark must be a valid text value' };
        }
        landmark = input.landmark.trim();
        if (landmark.length > 120) {
            return { error: 'Landmark cannot exceed 120 characters' };
        }
    }

    const rawState = input.state !== undefined ? input.state : existingAddress?.state;
    const rawCity = input.city !== undefined ? input.city : existingAddress?.city;
    const locationResult = validateCanonicalIndianLocation(rawState, rawCity);
    if (locationResult.error) {
        return { error: locationResult.error };
    }

    const rawPincode = input.pincode !== undefined ? input.pincode : existingAddress?.pincode;
    const pincodeResult = validateIndianPincodeValue(rawPincode);
    if (pincodeResult.error) {
        return { error: pincodeResult.error };
    }

    let addressType = existingAddress?.addressType || 'Home';
    if (input.addressType !== undefined) {
        if (typeof input.addressType !== 'string') {
            return { error: 'Address type must be Home, Work, or Other' };
        }
        const canonicalType = ADDRESS_TYPE_MAP.get(input.addressType.trim().toLowerCase());
        if (!canonicalType) {
            return { error: 'Address type must be Home, Work, or Other' };
        }
        addressType = canonicalType;
    }

    let isDefault = Boolean(existingAddress?.isDefault);
    if (input.isDefault !== undefined) {
        if (typeof input.isDefault !== 'boolean') {
            return { error: 'isDefault must be a boolean value' };
        }
        isDefault = input.isDefault;
    }

    return {
        value: {
            fullName,
            phone: phoneResult.value,
            addressLine,
            landmark,
            city: locationResult.city,
            state: locationResult.state,
            pincode: pincodeResult.value,
            addressType,
            isDefault
        }
    };
};

const ensureDbAndAuth = (req, res) => {
    if (mongoose.connection.readyState !== 1) {
        res.status(503).json({
            success: false,
            message: 'Database is not connected. Please try again later.'
        });
        return false;
    }

    if (!req.user?._id) {
        res.status(401).json({
            success: false,
            message: 'Authentication required. Please log in.'
        });
        return false;
    }

    return true;
};

export const getAddresses = async (req, res, next) => {
    try {
        if (!ensureDbAndAuth(req, res)) return undefined;

        const user = await User.findById(req.user._id).select('addresses');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        return res.status(200).json({
            success: true,
            addresses: formatSortedAddresses(user.addresses)
        });
    } catch (error) {
        return next(error);
    }
};

export const createAddress = async (req, res, next) => {
    try {
        if (!ensureDbAndAuth(req, res)) return undefined;

        const bodyCheck = validateBodyKeys(req.body);
        if (bodyCheck.error) {
            return res.status(400).json({
                success: false,
                message: bodyCheck.error
            });
        }

        const validation = validateAddressFields(req.body);
        if (validation.error) {
            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const user = await User.findById(req.user._id).select('addresses');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        if (user.addresses.length >= MAX_SAVED_ADDRESSES) {
            return res.status(400).json({
                success: false,
                code: 'ADDRESS_LIMIT_EXCEEDED',
                message: `You can save a maximum of ${MAX_SAVED_ADDRESSES} addresses.`
            });
        }

        const pincodeCheck = await verifyIndianAddressPincode({
            pincode: validation.value.pincode,
            city: validation.value.city,
            state: validation.value.state
        });
        if (!pincodeCheck.valid) {
            return res.status(pincodeCheck.status || 400).json({
                success: false,
                message: pincodeCheck.message
            });
        }

        const shouldBeDefault =
            user.addresses.length === 0 ? true : Boolean(validation.value.isDefault);

        if (shouldBeDefault) {
            for (const existing of user.addresses) {
                existing.isDefault = false;
            }
        }

        user.addresses.push({
            ...validation.value,
            isDefault: shouldBeDefault
        });

        await user.save();
        const createdAddress = user.addresses[user.addresses.length - 1];

        return res.status(201).json({
            success: true,
            message: 'Address saved successfully.',
            address: formatAddressResponse(createdAddress),
            addresses: formatSortedAddresses(user.addresses)
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid address input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }
        return next(error);
    }
};

export const updateAddress = async (req, res, next) => {
    try {
        if (!ensureDbAndAuth(req, res)) return undefined;

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid address ID'
            });
        }

        const bodyCheck = validateBodyKeys(req.body, { requireNonEmpty: true });
        if (bodyCheck.error) {
            return res.status(400).json({
                success: false,
                message: bodyCheck.error
            });
        }

        const user = await User.findById(req.user._id).select('addresses');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        const targetAddress = user.addresses.id(id);
        if (!targetAddress) {
            return res.status(404).json({
                success: false,
                message: 'Address not found.'
            });
        }

        const validation = validateAddressFields(req.body, targetAddress);
        if (validation.error) {
            return res.status(400).json({
                success: false,
                message: validation.error
            });
        }

        const locationChanged =
            req.body.pincode !== undefined ||
            req.body.city !== undefined ||
            req.body.state !== undefined;

        if (locationChanged) {
            const pincodeCheck = await verifyIndianAddressPincode({
                pincode: validation.value.pincode,
                city: validation.value.city,
                state: validation.value.state
            });
            if (!pincodeCheck.valid) {
                return res.status(pincodeCheck.status || 400).json({
                    success: false,
                    message: pincodeCheck.message
                });
            }
        }

        const wasDefault = Boolean(targetAddress.isDefault);

        targetAddress.fullName = validation.value.fullName;
        targetAddress.phone = validation.value.phone;
        targetAddress.addressLine = validation.value.addressLine;
        targetAddress.landmark = validation.value.landmark;
        targetAddress.city = validation.value.city;
        targetAddress.state = validation.value.state;
        targetAddress.pincode = validation.value.pincode;
        targetAddress.addressType = validation.value.addressType;

        if (req.body.isDefault === true) {
            for (const entry of user.addresses) {
                entry.isDefault = entry._id.equals(targetAddress._id);
            }
        } else if (req.body.isDefault === false && wasDefault) {
            if (user.addresses.length === 1) {
                targetAddress.isDefault = true;
            } else {
                targetAddress.isDefault = false;
                const fallbackDefault = user.addresses.find(
                    (entry) => !entry._id.equals(targetAddress._id)
                );
                if (fallbackDefault) {
                    fallbackDefault.isDefault = true;
                }
            }
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Address updated successfully.',
            address: formatAddressResponse(targetAddress),
            addresses: formatSortedAddresses(user.addresses)
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid address input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }
        return next(error);
    }
};

export const deleteAddress = async (req, res, next) => {
    try {
        if (!ensureDbAndAuth(req, res)) return undefined;

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid address ID'
            });
        }

        const user = await User.findById(req.user._id).select('addresses');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        const targetAddress = user.addresses.id(id);
        if (!targetAddress) {
            return res.status(404).json({
                success: false,
                message: 'Address not found.'
            });
        }

        const wasDefault = Boolean(targetAddress.isDefault);
        targetAddress.deleteOne();

        if (wasDefault && user.addresses.length > 0) {
            user.addresses[0].isDefault = true;
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Address deleted successfully.',
            addresses: formatSortedAddresses(user.addresses)
        });
    } catch (error) {
        return next(error);
    }
};

export const setDefaultAddress = async (req, res, next) => {
    try {
        if (!ensureDbAndAuth(req, res)) return undefined;

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid address ID'
            });
        }

        const user = await User.findById(req.user._id).select('addresses');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        const targetAddress = user.addresses.id(id);
        if (!targetAddress) {
            return res.status(404).json({
                success: false,
                message: 'Address not found.'
            });
        }

        for (const entry of user.addresses) {
            entry.isDefault = entry._id.equals(targetAddress._id);
        }

        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Default address updated successfully.',
            address: formatAddressResponse(targetAddress),
            addresses: formatSortedAddresses(user.addresses)
        });
    } catch (error) {
        return next(error);
    }
};
