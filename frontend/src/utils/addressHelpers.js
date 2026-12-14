import { INDIAN_STATES, getCitiesByState } from '../data/indianLocations.js';

export const ADDRESS_TYPES = ['Home', 'Work', 'Other'];
export const MAX_SAVED_ADDRESSES = 10;

const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export const createEmptyAddressForm = (user = null) => ({
    fullName: typeof user?.name === 'string' ? user.name : '',
    phone: typeof user?.phone === 'string' ? user.phone : '',
    addressLine: '',
    landmark: '',
    state: '',
    city: '',
    pincode: '',
    addressType: 'Home',
    isDefault: false
});

export const mapAddressToFormData = (address) => ({
    fullName: typeof address?.fullName === 'string' ? address.fullName : '',
    phone: typeof address?.phone === 'string' ? address.phone : '',
    addressLine: typeof address?.addressLine === 'string' ? address.addressLine : '',
    landmark: typeof address?.landmark === 'string' ? address.landmark : '',
    state: typeof address?.state === 'string' ? address.state : '',
    city: typeof address?.city === 'string' ? address.city : '',
    pincode: typeof address?.pincode === 'string' ? address.pincode : '',
    addressType: ADDRESS_TYPES.includes(address?.addressType) ? address.addressType : 'Home',
    isDefault: Boolean(address?.isDefault)
});

/**
 * Validates saved address form fields client-side before sending API requests.
 */
export const validateAddressForm = (formData = {}) => {
    const fullName = typeof formData.fullName === 'string' ? formData.fullName.trim() : '';
    const phone = typeof formData.phone === 'string' ? formData.phone.trim() : '';
    const addressLine =
        typeof formData.addressLine === 'string' ? formData.addressLine.trim() : '';
    const landmark = typeof formData.landmark === 'string' ? formData.landmark.trim() : '';
    const state = typeof formData.state === 'string' ? formData.state.trim() : '';
    const city = typeof formData.city === 'string' ? formData.city.trim() : '';
    const pincode = typeof formData.pincode === 'string' ? formData.pincode.trim() : '';
    const addressType = ADDRESS_TYPES.includes(formData.addressType)
        ? formData.addressType
        : 'Home';
    const isDefault = Boolean(formData.isDefault);

    if (fullName.length < 2 || fullName.length > 80) {
        return {
            valid: false,
            message: 'Full name must be between 2 and 80 characters.'
        };
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!PHONE_REGEX.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return {
            valid: false,
            message: 'Please enter a valid phone number (7 to 15 digits).'
        };
    }

    if (addressLine.length < 5 || addressLine.length > 300) {
        return {
            valid: false,
            message: 'Address line must be between 5 and 300 characters.'
        };
    }

    if (landmark.length > 120) {
        return {
            valid: false,
            message: 'Landmark cannot exceed 120 characters.'
        };
    }

    if (!state || !INDIAN_STATES.includes(state)) {
        return {
            valid: false,
            message: 'Please select a valid state or union territory.'
        };
    }

    const validCities = getCitiesByState(state);
    if (!city || !validCities.includes(city)) {
        return {
            valid: false,
            message: 'Please select a valid city or district.'
        };
    }

    if (!PINCODE_REGEX.test(pincode)) {
        return {
            valid: false,
            message: 'Please provide a valid 6-digit Indian PIN code (cannot start with 0).'
        };
    }

    return {
        valid: true,
        payload: {
            fullName,
            phone,
            addressLine,
            landmark,
            state,
            city,
            pincode,
            addressType,
            isDefault
        }
    };
};

/**
 * Returns the default saved address, or the first saved address if none is marked default.
 */
export const getDefaultOrFirstAddress = (addresses = []) => {
    if (!Array.isArray(addresses) || addresses.length === 0) {
        return null;
    }

    return addresses.find((entry) => entry?.isDefault) || addresses[0];
};

/**
 * Maps a saved address into Checkout's shipping form state without altering
 * existing user email handling.
 */
export const mapSavedAddressToCheckoutForm = (address, user = null, prevFormData = {}) => {
    if (!address || typeof address !== 'object') {
        return {
            name: user?.name || prevFormData?.name || '',
            email: user?.email || prevFormData?.email || '',
            phone: user?.phone || prevFormData?.phone || '',
            address: '',
            city: '',
            state: '',
            pincode: ''
        };
    }

    const addressLine = typeof address.addressLine === 'string' ? address.addressLine.trim() : '';
    const landmark = typeof address.landmark === 'string' ? address.landmark.trim() : '';
    const combinedAddress = landmark ? `${addressLine}, ${landmark}` : addressLine;

    return {
        name: typeof address.fullName === 'string' ? address.fullName : user?.name || '',
        email: prevFormData?.email || user?.email || '',
        phone: typeof address.phone === 'string' ? address.phone : user?.phone || '',
        address: combinedAddress,
        city: typeof address.city === 'string' ? address.city : '',
        state: typeof address.state === 'string' ? address.state : '',
        pincode: typeof address.pincode === 'string' ? address.pincode : ''
    };
};
