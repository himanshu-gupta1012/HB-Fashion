const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const requestAddressApi = async (
    token,
    path,
    options = {},
    fallbackErrorMessage = 'Failed to process address request.'
) => {
    let response;

    try {
        response = await fetch(`${API_BASE_URL}/api/addresses${path}`, {
            method: options.method || 'GET',
            headers: {
                ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                Authorization: `Bearer ${token}`
            },
            ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
            ...(options.signal ? { signal: options.signal } : {})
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

const ensureValidAuthToken = (token, message) => {
    if (!token || typeof token !== 'string' || !token.trim()) {
        const error = new Error(message);
        error.status = 401;
        throw error;
    }
    return token.trim();
};

const ensureValidAddressId = (addressId) => {
    const cleanId = typeof addressId === 'string' ? addressId.trim() : '';
    if (!cleanId) {
        const error = new Error('Invalid address ID');
        error.status = 400;
        throw error;
    }
    return cleanId;
};

/**
 * Fetches all saved addresses belonging to the authenticated user.
 */
export const fetchSavedAddresses = async (token, options = {}) => {
    const cleanToken = ensureValidAuthToken(token, 'Please log in to view your saved addresses.');
    return requestAddressApi(
        cleanToken,
        '',
        { method: 'GET', signal: options?.signal },
        'Failed to load saved addresses. Please try again.'
    );
};

/**
 * Creates a new saved address for the authenticated user.
 */
export const createSavedAddress = async (token, payload, options = {}) => {
    const cleanToken = ensureValidAuthToken(token, 'Please log in to save an address.');
    return requestAddressApi(
        cleanToken,
        '',
        { method: 'POST', body: payload, signal: options?.signal },
        'Failed to save address. Please try again.'
    );
};

/**
 * Updates an existing saved address owned by the authenticated user.
 */
export const updateSavedAddress = async (token, addressId, payload, options = {}) => {
    const cleanToken = ensureValidAuthToken(token, 'Please log in to update this address.');
    const cleanId = ensureValidAddressId(addressId);
    return requestAddressApi(
        cleanToken,
        `/${encodeURIComponent(cleanId)}`,
        { method: 'PATCH', body: payload, signal: options?.signal },
        'Failed to update address. Please try again.'
    );
};

/**
 * Deletes an existing saved address owned by the authenticated user.
 */
export const deleteSavedAddress = async (token, addressId, options = {}) => {
    const cleanToken = ensureValidAuthToken(token, 'Please log in to delete this address.');
    const cleanId = ensureValidAddressId(addressId);
    return requestAddressApi(
        cleanToken,
        `/${encodeURIComponent(cleanId)}`,
        { method: 'DELETE', signal: options?.signal },
        'Failed to delete address. Please try again.'
    );
};

/**
 * Marks a saved address as the default shipping address.
 */
export const setDefaultSavedAddress = async (token, addressId, options = {}) => {
    const cleanToken = ensureValidAuthToken(token, 'Please log in to set your default address.');
    const cleanId = ensureValidAddressId(addressId);
    return requestAddressApi(
        cleanToken,
        `/${encodeURIComponent(cleanId)}/default`,
        { method: 'PATCH', signal: options?.signal },
        'Failed to update default address. Please try again.'
    );
};
