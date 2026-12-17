const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

/**
 * Reads the current session JWT token from sessionStorage when available.
 */
export const getStoredAuthToken = () => {
    try {
        if (typeof globalThis.sessionStorage === 'undefined') {
            return '';
        }
        const rawToken = globalThis.sessionStorage.getItem('token');
        return typeof rawToken === 'string' ? rawToken.trim() : '';
    } catch {
        return '';
    }
};

const resolveAuthRequestOptions = (tokenOrOptions) => {
    if (typeof tokenOrOptions === 'string') {
        return { token: tokenOrOptions.trim(), signal: undefined };
    }
    if (tokenOrOptions && typeof tokenOrOptions === 'object') {
        return {
            token:
                typeof tokenOrOptions.token === 'string' && tokenOrOptions.token.trim()
                    ? tokenOrOptions.token.trim()
                    : getStoredAuthToken(),
            signal: tokenOrOptions.signal
        };
    }
    return { token: getStoredAuthToken(), signal: undefined };
};

/**
 * Centralized JSON fetch wrapper for /api/auth/* endpoints.
 * Normalizes network and API errors while preserving HTTP status codes.
 */
const requestAuthApi = async (
    endpoint,
    { method = 'GET', payload, token, signal } = {},
    fallbackErrorMessage = 'Something went wrong. Please try again.'
) => {
    let response;
    const headers = {};

    if (payload !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    try {
        response = await fetch(`${API_BASE_URL}/api/auth/${endpoint}`, {
            method,
            headers,
            ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
            ...(signal ? { signal } : {})
        });
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw err;
        }
        throw new Error(
            'Unable to connect to the server. Please make sure the backend is running and try again.',
            { cause: err }
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        const error = new Error(data.message || fallbackErrorMessage);
        error.status = response.status;
        if (data?.code) {
            error.code = data.code;
        }
        throw error;
    }

    return data;
};

/**
 * Sends a JSON POST request to an auth endpoint and normalizes API and network errors.
 */
export const postAuth = async (endpoint, payload) =>
    requestAuthApi(
        endpoint,
        { method: 'POST', payload },
        'Something went wrong. Please try again.'
    );

/**
 * Normalizes authenticated user fields returned by the backend auth endpoints.
 */
export const buildSafeAuthUser = (userData) => {
    if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
        return null;
    }

    const safeUser = {
        id: userData.id ?? userData._id ?? '',
        name: typeof userData.name === 'string' ? userData.name : '',
        email: typeof userData.email === 'string' ? userData.email : '',
        phone: typeof userData.phone === 'string' ? userData.phone : ''
    };

    if (typeof userData.authProvider === 'string' && userData.authProvider.trim()) {
        safeUser.authProvider = userData.authProvider.trim();
    }

    return safeUser;
};

/**
 * Fetches the authenticated user's profile via GET /api/auth/me.
 */
export const fetchCurrentUser = async (tokenOrOptions) => {
    const { token, signal } = resolveAuthRequestOptions(tokenOrOptions);
    if (!token) {
        const error = new Error('Please log in to view your profile.');
        error.status = 401;
        throw error;
    }

    const data = await requestAuthApi(
        'me',
        { method: 'GET', token, signal },
        'Failed to load profile. Please try again.'
    );
    const safeUser = buildSafeAuthUser(data?.user);
    if (!safeUser) {
        throw new Error('Invalid profile response from server.');
    }

    return {
        ...data,
        user: safeUser
    };
};

/**
 * Updates the authenticated user's profile (name and/or phone) via PATCH /api/auth/me.
 */
export const updateCurrentUser = async (payload, tokenOrOptions) => {
    const { token, signal } = resolveAuthRequestOptions(tokenOrOptions);
    if (!token) {
        const error = new Error('Please log in to update your profile.');
        error.status = 401;
        throw error;
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        const error = new Error('Invalid profile update payload.');
        error.status = 400;
        throw error;
    }

    const data = await requestAuthApi(
        'me',
        { method: 'PATCH', payload, token, signal },
        'Failed to update profile. Please try again.'
    );
    const safeUser = buildSafeAuthUser(data?.user);
    if (!safeUser) {
        throw new Error('Invalid profile update response from server.');
    }

    return {
        ...data,
        user: safeUser
    };
};

/**
 * Changes the authenticated user's password via POST /api/auth/change-password.
 */
export const changeCurrentPassword = async (payload, tokenOrOptions) => {
    const { token, signal } = resolveAuthRequestOptions(tokenOrOptions);
    if (!token) {
        const error = new Error('Please log in to change your password.');
        error.status = 401;
        throw error;
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        const error = new Error('Invalid password change payload.');
        error.status = 400;
        throw error;
    }

    return requestAuthApi(
        'change-password',
        { method: 'POST', payload, token, signal },
        'Failed to change password. Please try again.'
    );
};

/**
 * Verifies a Google Identity Services ID token via POST /api/auth/google
 * and returns `{ token, user }` ready for AuthContext.login().
 */
export const authenticateWithGoogle = async (credential) => {
    const cleanCredential = typeof credential === 'string' ? credential.trim() : '';
    if (!cleanCredential) {
        throw new Error('Google sign-in did not return valid credentials. Please try again.');
    }

    const data = await postAuth('google', { credential: cleanCredential });
    const safeUser = buildSafeAuthUser(data?.user);

    if (!data?.token || typeof data.token !== 'string' || !data.token.trim() || !safeUser) {
        throw new Error('Invalid login response from server.');
    }

    return {
        token: data.token.trim(),
        user: safeUser
    };
};

/**
 * Requests a password reset email via POST /api/auth/forgot-password.
 */
export const requestPasswordReset = async (email, options = {}) => {
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    if (!cleanEmail) {
        const error = new Error('Please provide a valid email address.');
        error.status = 400;
        throw error;
    }

    return requestAuthApi(
        'forgot-password',
        { method: 'POST', payload: { email: cleanEmail }, signal: options?.signal },
        'Unable to process password reset request. Please try again.'
    );
};

/**
 * Completes a password reset via POST /api/auth/reset-password.
 */
export const resetPasswordWithToken = async (
    { token, newPassword, confirmPassword } = {},
    options = {}
) => {
    const cleanToken = typeof token === 'string' ? token.trim() : '';
    if (!cleanToken) {
        const error = new Error('Reset token is invalid or has expired.');
        error.status = 400;
        throw error;
    }

    return requestAuthApi(
        'reset-password',
        {
            method: 'POST',
            payload: { token: cleanToken, newPassword, confirmPassword },
            signal: options?.signal
        },
        'Unable to reset password. Please try again.'
    );
};
