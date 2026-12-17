const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const requestOrderApi = async (token, path, options = {}, fallbackErrorMessage) => {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/orders${path}`, {
            method: options.method || 'GET',
            headers: {
                ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
                Authorization: `Bearer ${token}`
            },
            ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {})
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
        const error = new Error(data.message || fallbackErrorMessage);
        error.status = response.status;
        if (data?.code) {
            error.code = data.code;
        }
        if (data?.stockError) {
            error.stockError = data.stockError;
        }
        throw error;
    }

    return data;
};

/**
 * Places an authenticated order via POST /api/orders.
 */
export const createOrder = async (token, orderPayload) => {
    if (!token || typeof token !== 'string') {
        throw new Error('Please log in to place your order.');
    }

    return requestOrderApi(
        token,
        '',
        { method: 'POST', body: orderPayload },
        'Failed to place order. Please try again.'
    );
};

/**
 * Fetches orders belonging to the currently authenticated user.
 */
export const fetchMyOrders = async (token) => {
    if (!token || typeof token !== 'string') {
        throw new Error('Please log in to view your orders.');
    }

    return requestOrderApi(
        token,
        '/my',
        { method: 'GET' },
        'Failed to load orders. Please try again.'
    );
};

/**
 * Fetches full details for a single order owned by the authenticated user.
 */
export const fetchOrderById = async (token, orderId) => {
    if (!token || typeof token !== 'string') {
        throw new Error('Please log in to view order details.');
    }

    const cleanOrderId = typeof orderId === 'string' ? orderId.trim() : '';
    if (!cleanOrderId) {
        const error = new Error('Invalid order ID');
        error.status = 400;
        throw error;
    }

    return requestOrderApi(
        token,
        `/${encodeURIComponent(cleanOrderId)}`,
        { method: 'GET' },
        'Failed to load order details. Please try again.'
    );
};

/**
 * Cancels an eligible order owned by the authenticated user.
 */
export const cancelOrder = async (token, orderId) => {
    if (!token || typeof token !== 'string') {
        throw new Error('Please log in to cancel this order.');
    }

    const cleanOrderId = typeof orderId === 'string' ? orderId.trim() : '';
    if (!cleanOrderId) {
        const error = new Error('Invalid order ID');
        error.status = 400;
        throw error;
    }

    return requestOrderApi(
        token,
        `/${encodeURIComponent(cleanOrderId)}/cancel`,
        { method: 'PATCH' },
        'Failed to cancel order. Please try again.'
    );
};
