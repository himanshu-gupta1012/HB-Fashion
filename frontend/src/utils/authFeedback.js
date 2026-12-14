import {
    postAuth,
    requestPasswordReset,
    resetPasswordWithToken
} from './authApi.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const DEFAULT_FORGOT_PASSWORD_MESSAGE =
    'If an account with that email exists, password reset instructions have been sent.';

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

/**
 * Validates the forgot-password email input before API submission.
 */
export const validateForgotPasswordEmail = (email) => {
    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
        return {
            valid: false,
            message: 'Please enter a valid email address.'
        };
    }

    return {
        valid: true,
        email: trimmedEmail
    };
};

/**
 * Submits POST /api/auth/forgot-password and returns a generic non-enumerating status message.
 */
export const submitForgotPasswordForm = async ({
    email,
    requestPasswordResetImpl = requestPasswordReset
} = {}) => {
    const validation = validateForgotPasswordEmail(email);
    if (!validation.valid) {
        return {
            ok: false,
            kind: 'error',
            message: validation.message
        };
    }

    try {
        const data = await requestPasswordResetImpl(validation.email);
        const serverMessage =
            typeof data?.message === 'string' && data.message.trim()
                ? data.message.trim()
                : DEFAULT_FORGOT_PASSWORD_MESSAGE;

        return {
            ok: true,
            kind: 'success',
            message: serverMessage
        };
    } catch (err) {
        return {
            ok: false,
            kind: 'error',
            message: formatAuthErrorMessage(
                err,
                'Unable to process your request right now. Please try again.'
            )
        };
    }
};

/**
 * Validates token and password fields for POST /api/auth/reset-password.
 */
export const validateResetPasswordFields = ({
    token,
    newPassword,
    confirmPassword
} = {}) => {
    const cleanToken = typeof token === 'string' ? token.trim() : '';
    const passwordValue = typeof newPassword === 'string' ? newPassword : '';
    const confirmValue = typeof confirmPassword === 'string' ? confirmPassword : '';

    if (!cleanToken) {
        return {
            valid: false,
            message: 'This password reset link is missing or invalid. Please request a new one.'
        };
    }

    if (!passwordValue) {
        return {
            valid: false,
            message: 'New password is required.'
        };
    }

    if (passwordValue.length < 6) {
        return {
            valid: false,
            message: 'Password must be at least 6 characters.'
        };
    }

    if (!confirmValue) {
        return {
            valid: false,
            message: 'Please confirm your new password.'
        };
    }

    if (passwordValue !== confirmValue) {
        return {
            valid: false,
            message: 'New password and confirm password do not match.'
        };
    }

    return {
        valid: true,
        payload: {
            token: cleanToken,
            newPassword: passwordValue,
            confirmPassword: confirmValue
        }
    };
};

/**
 * Executes POST /api/auth/reset-password and returns normalized UI feedback.
 */
export const submitResetPasswordForm = async ({
    token,
    newPassword,
    confirmPassword,
    resetPasswordImpl = resetPasswordWithToken
} = {}) => {
    const validation = validateResetPasswordFields({
        token,
        newPassword,
        confirmPassword
    });
    if (!validation.valid) {
        return {
            ok: false,
            kind: 'error',
            message: validation.message
        };
    }

    try {
        const data = await resetPasswordImpl(validation.payload);
        return {
            ok: true,
            kind: 'success',
            message:
                typeof data?.message === 'string' && data.message.trim()
                    ? data.message.trim()
                    : 'Your password has been reset successfully. Please sign in with your new password.'
        };
    } catch (err) {
        return {
            ok: false,
            kind: 'error',
            message: formatAuthErrorMessage(
                err,
                'Unable to reset password. Please request a new reset link and try again.'
            )
        };
    }
};
