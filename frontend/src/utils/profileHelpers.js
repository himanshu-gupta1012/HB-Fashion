import {
    buildSafeAuthUser,
    changeCurrentPassword,
    updateCurrentUser
} from './authApi.js';

const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;

const resolveStorage = (storage) => {
    if (storage !== undefined) {
        return storage;
    }
    try {
        return typeof globalThis.sessionStorage !== 'undefined' ? globalThis.sessionStorage : null;
    } catch {
        return null;
    }
};

/**
 * Clears token and user snapshot from sessionStorage safely.
 */
export const clearStoredAuthSnapshot = (storage) => {
    const targetStorage = resolveStorage(storage);
    if (!targetStorage) return;

    try {
        targetStorage.removeItem('token');
        targetStorage.removeItem('user');
    } catch {
        // Ignore storage errors in restricted environments
    }
};

/**
 * Reads and validates the persisted `{ token, user }` snapshot from sessionStorage.
 */
export const readStoredAuthSnapshot = (storage) => {
    const targetStorage = resolveStorage(storage);
    if (!targetStorage) {
        return { token: null, user: null };
    }

    try {
        const storedToken = targetStorage.getItem('token');
        const storedUserRaw = targetStorage.getItem('user');

        if (!storedToken || !storedToken.trim() || !storedUserRaw) {
            return { token: null, user: null };
        }

        const parsedUser = JSON.parse(storedUserRaw);
        const safeUser = buildSafeAuthUser(parsedUser);

        if (!safeUser || (!safeUser.id && !safeUser.email)) {
            clearStoredAuthSnapshot(targetStorage);
            return { token: null, user: null };
        }

        return {
            token: storedToken.trim(),
            user: safeUser
        };
    } catch {
        clearStoredAuthSnapshot(targetStorage);
        return { token: null, user: null };
    }
};

/**
 * Persists token and sanitized user snapshot to sessionStorage.
 */
export const writeStoredAuthSnapshot = (token, userData, storage) => {
    const safeUser = buildSafeAuthUser(userData);
    if (!token || typeof token !== 'string' || !token.trim() || !safeUser) {
        throw new Error('Invalid authentication data');
    }

    const cleanToken = token.trim();
    const targetStorage = resolveStorage(storage);
    if (targetStorage) {
        targetStorage.setItem('token', cleanToken);
        targetStorage.setItem('user', JSON.stringify(safeUser));
    }

    return {
        token: cleanToken,
        user: safeUser
    };
};

/**
 * Updates only the user snapshot in React state and sessionStorage without
 * overwriting the stored authentication token.
 */
export const updateStoredUserSnapshot = (prevAuth, userData, storage) => {
    const safeUser = buildSafeAuthUser(userData);
    if (!safeUser || (!safeUser.id && !safeUser.email)) {
        throw new Error('Invalid user profile data');
    }

    if (!prevAuth?.token) {
        return prevAuth;
    }

    const nextUser = {
        ...(prevAuth.user || {}),
        ...safeUser
    };

    const targetStorage = resolveStorage(storage);
    if (targetStorage) {
        try {
            targetStorage.setItem('user', JSON.stringify(nextUser));
        } catch {
            // Ignore storage errors in restricted environments
        }
    }

    return {
        ...prevAuth,
        user: nextUser
    };
};

/**
 * Computes two-letter user initials for the profile avatar.
 */
export const getUserInitials = (name, email) => {
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (trimmedName) {
        const parts = trimmedName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
        }
        return parts[0].slice(0, 2).toUpperCase();
    }

    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    return trimmedEmail ? trimmedEmail[0].toUpperCase() : 'HB';
};

/**
 * Validates profile edit inputs using the same name and phone conventions
 * enforced by the backend.
 */
export const validateProfileFields = (formData = {}) => {
    const name = typeof formData.name === 'string' ? formData.name.trim() : '';
    const phone = typeof formData.phone === 'string' ? formData.phone.trim() : '';

    if (!name) {
        return {
            valid: false,
            message: 'Full name is required.'
        };
    }

    if (name.length < 2 || name.length > 80) {
        return {
            valid: false,
            message: 'Full name must be between 2 and 80 characters.'
        };
    }

    if (phone) {
        const digitsOnly = phone.replace(/\D/g, '');
        if (!PHONE_REGEX.test(phone) || digitsOnly.length < 7 || digitsOnly.length > 15) {
            return {
                valid: false,
                message: 'Please provide a valid phone number (7 to 15 digits).'
            };
        }
    }

    return {
        valid: true,
        payload: {
            name,
            phone
        }
    };
};

/**
 * Validates profile edits, submits PATCH /api/auth/me, and synchronizes AuthContext.
 */
export const submitProfileUpdate = async ({
    formData,
    token,
    updateCurrentUserImpl = updateCurrentUser,
    updateUser,
    onUnauthorized
} = {}) => {
    const validation = validateProfileFields(formData);
    if (!validation.valid) {
        return {
            ok: false,
            kind: 'error',
            message: validation.message
        };
    }

    try {
        const data = await updateCurrentUserImpl(validation.payload, token);
        const updatedUser = buildSafeAuthUser(data?.user);
        if (!updatedUser) {
            return {
                ok: false,
                kind: 'error',
                message: 'Invalid profile update response from server.'
            };
        }

        if (typeof updateUser === 'function') {
            updateUser(updatedUser);
        }

        return {
            ok: true,
            kind: 'success',
            message:
                typeof data?.message === 'string' && data.message.trim()
                    ? data.message.trim()
                    : 'Profile updated successfully.',
            user: updatedUser
        };
    } catch (err) {
        if (err?.status === 401) {
            if (typeof onUnauthorized === 'function') {
                onUnauthorized();
            }
            return {
                ok: false,
                unauthorized: true,
                kind: 'error',
                message: err.message || 'Your session has expired. Please log in again.'
            };
        }

        return {
            ok: false,
            kind: 'error',
            message: err?.message || 'Unable to update profile. Please try again.'
        };
    }
};

/**
 * Validates current, new, and confirm password fields against existing signup rules.
 */
export const validateChangePasswordFields = (formData = {}) => {
    const currentPassword =
        typeof formData.currentPassword === 'string' ? formData.currentPassword : '';
    const newPassword =
        typeof formData.newPassword === 'string' ? formData.newPassword : '';
    const confirmPassword =
        typeof formData.confirmPassword === 'string' ? formData.confirmPassword : '';

    if (!currentPassword) {
        return {
            valid: false,
            message: 'Current password is required.'
        };
    }

    if (!newPassword) {
        return {
            valid: false,
            message: 'New password is required.'
        };
    }

    if (newPassword.length < 6) {
        return {
            valid: false,
            message: 'New password must be at least 6 characters.'
        };
    }

    if (!confirmPassword) {
        return {
            valid: false,
            message: 'Please confirm your new password.'
        };
    }

    if (newPassword !== confirmPassword) {
        return {
            valid: false,
            message: 'New password and confirm password do not match.'
        };
    }

    if (newPassword === currentPassword) {
        return {
            valid: false,
            message: 'New password must be different from your current password.'
        };
    }

    return {
        valid: true,
        payload: {
            currentPassword,
            newPassword,
            confirmPassword
        }
    };
};

/**
 * Validates password inputs, submits POST /api/auth/change-password, and
 * normalizes success/error/unauthorized feedback without persisting passwords.
 */
export const submitChangePassword = async ({
    formData,
    token,
    changeCurrentPasswordImpl = changeCurrentPassword,
    onUnauthorized
} = {}) => {
    const validation = validateChangePasswordFields(formData);
    if (!validation.valid) {
        return {
            ok: false,
            kind: 'error',
            message: validation.message
        };
    }

    try {
        const data = await changeCurrentPasswordImpl(validation.payload, token);
        return {
            ok: true,
            kind: 'success',
            message:
                typeof data?.message === 'string' && data.message.trim()
                    ? data.message.trim()
                    : 'Password updated successfully.'
        };
    } catch (err) {
        if (err?.status === 401) {
            if (typeof onUnauthorized === 'function') {
                onUnauthorized();
            }
            return {
                ok: false,
                unauthorized: true,
                kind: 'error',
                message: err.message || 'Your session has expired. Please log in again.'
            };
        }

        return {
            ok: false,
            kind: 'error',
            message: err?.message || 'Unable to change password. Please try again.'
        };
    }
};
