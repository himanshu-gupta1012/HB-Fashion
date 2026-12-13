const API_BASE_URL = import.meta.env?.VITE_API_URL || 'http://localhost:5000';

/**
 * Sends a JSON POST request to an auth endpoint and normalizes API and network errors.
 */
export const postAuth = async (endpoint, payload) => {
    let response;

    try {
        response = await fetch(`${API_BASE_URL}/api/auth/${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
    } catch {
        throw new Error(
            'Unable to connect to the server. Please make sure the backend is running and try again.'
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        throw new Error(data.message || 'Something went wrong. Please try again.');
    }

    return data;
};

/**
 * Normalizes authenticated user fields returned by the backend auth endpoints.
 */
export const buildSafeAuthUser = (userData) => {
    if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
        return null;
    }

    return {
        id: userData.id ?? userData._id ?? '',
        name: typeof userData.name === 'string' ? userData.name : '',
        email: typeof userData.email === 'string' ? userData.email : '',
        phone: typeof userData.phone === 'string' ? userData.phone : ''
    };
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
