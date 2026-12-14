import { postAuth } from './authApi.js';

export const DEFAULT_SIGNUP_SUCCESS_MESSAGE =
    'Account created successfully! Redirecting you to Sign In...';

/**
 * Normalizes API or network errors from authentication flows into
 * user-friendly, non-sensitive feedback messages.
 */
export const formatAuthErrorMessage = (
    error,
    fallbackMessage = 'Something went wrong. Please try again.'
) => {
    const rawMessage =
        typeof error === 'string'
            ? error
            : typeof error?.message === 'string'
              ? error.message
              : '';

    const trimmed = rawMessage.trim();
    if (!trimmed) {
        return fallbackMessage;
    }

    if (/failed to fetch|networkerror|load failed/i.test(trimmed)) {
        return 'Unable to connect to the server. Please make sure the backend is running and try again.';
    }

    return trimmed;
};

/**
 * Validates signup inputs before sending the request while preserving
 * existing client-side rules.
 */
export const validateSignupFields = (formData = {}) => {
    const name = typeof formData.name === 'string' ? formData.name.trim() : '';
    const email = typeof formData.email === 'string' ? formData.email.trim() : '';
    const phone = typeof formData.phone === 'string' ? formData.phone.trim() : '';
    const password = typeof formData.password === 'string' ? formData.password : '';
    const confirmPassword =
        typeof formData.confirmPassword === 'string' ? formData.confirmPassword : '';

    if (!name || !email || !password) {
        return {
            valid: false,
            message: 'Name, email, and password are required.'
        };
    }

    if (password !== confirmPassword) {
        return {
            valid: false,
            message: 'Passwords do not match!'
        };
    }

    return {
        valid: true,
        payload: {
            name,
            email,
            phone,
            password
        }
    };
};

/**
 * Executes the signup submission without blocking browser dialogs and returns
 * a normalized inline feedback result.
 */
export const submitSignupForm = async ({ formData, postAuthImpl = postAuth } = {}) => {
    const validation = validateSignupFields(formData);
    if (!validation.valid) {
        return {
            ok: false,
            kind: 'error',
            message: validation.message
        };
    }

    try {
        const data = await postAuthImpl('signup', validation.payload);
        const serverMessage =
            typeof data?.message === 'string' ? data.message.trim() : '';
        const friendlyMessage = serverMessage
            ? `${serverMessage}. Redirecting you to Sign In...`
            : DEFAULT_SIGNUP_SUCCESS_MESSAGE;

        return {
            ok: true,
            kind: 'success',
            message: friendlyMessage,
            loginNotice: serverMessage
                ? `${serverMessage}. Please sign in with your new account.`
                : 'Account created successfully. Please sign in with your new account.'
        };
    } catch (err) {
        return {
            ok: false,
            kind: 'error',
            message: formatAuthErrorMessage(err, 'Signup failed. Please try again.')
        };
    }
};
