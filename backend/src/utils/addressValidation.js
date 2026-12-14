import { findCanonicalCityInState, findCanonicalState } from '../data/indianLocations.js';
import { verifyIndianPincode } from '../services/pincodeService.js';

export const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;
export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
export const ADDRESS_TYPES = ['Home', 'Work', 'Other'];

export const validateAddressPhone = (rawPhone) => {
    const phone = typeof rawPhone === 'string' ? rawPhone.trim() : '';
    const phoneDigits = phone.replace(/\D/g, '');
    if (!PHONE_REGEX.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return { error: 'Please provide a valid phone number' };
    }
    return { value: phone };
};

export const validateCanonicalIndianLocation = (rawStateInput, rawCityInput) => {
    const rawState = typeof rawStateInput === 'string' ? rawStateInput.trim() : '';
    if (!rawState) {
        return { error: 'State is required' };
    }

    const canonicalState = findCanonicalState(rawState);
    if (!canonicalState) {
        return { error: 'Please select a valid Indian state or union territory' };
    }

    const rawCity = typeof rawCityInput === 'string' ? rawCityInput.trim() : '';
    if (!rawCity) {
        return { error: 'City is required' };
    }

    const canonicalCity = findCanonicalCityInState(canonicalState, rawCity);
    if (!canonicalCity) {
        return { error: `Selected city "${rawCity}" is not valid for ${canonicalState}` };
    }

    return {
        state: canonicalState,
        city: canonicalCity
    };
};

export const validateIndianPincodeValue = (rawPincode) => {
    const pincode = typeof rawPincode === 'string' ? rawPincode.trim() : '';
    if (!PINCODE_REGEX.test(pincode)) {
        return { error: 'Please provide a valid 6-digit Indian PIN code (cannot start with 0)' };
    }
    return { value: pincode };
};

export const verifyIndianAddressPincode = async ({ pincode, city, state }) =>
    verifyIndianPincode(pincode, { city, state });
