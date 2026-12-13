/**
 * Builds the Order Success route with an `orderId` query parameter so
 * refreshing the browser can recover the order via GET /api/orders/:id.
 */
export const buildOrderSuccessUrl = (orderId) => {
    const cleanId =
        typeof orderId === 'string'
            ? orderId.trim()
            : orderId !== undefined && orderId !== null
              ? String(orderId).trim()
              : '';

    return cleanId
        ? `/order-success?orderId=${encodeURIComponent(cleanId)}`
        : '/order-success';
};

/**
 * Extracts the order ID from either route params (`/order-success/:id`)
 * or the `?orderId=` query string.
 */
export const extractOrderSuccessId = (paramsId, search = '') => {
    if (typeof paramsId === 'string' && paramsId.trim()) {
        return paramsId.trim();
    }

    if (typeof search === 'string' && search.trim()) {
        const searchParams = new URLSearchParams(search);
        const queryOrderId = searchParams.get('orderId');
        if (queryOrderId && queryOrderId.trim()) {
            return queryOrderId.trim();
        }
    }

    return '';
};

/**
 * Classifies order recovery API errors into UI states without exposing sensitive details.
 */
export const classifyOrderSuccessError = (err) => {
    if (err?.status === 400 || err?.status === 404) {
        return {
            kind: 'not_found',
            message: err.message || 'We could not find this order.'
        };
    }

    if (err?.status === 403) {
        return {
            kind: 'forbidden',
            message: 'You do not have permission to view this order.'
        };
    }

    return {
        kind: 'error',
        message: err?.message || 'Unable to load order confirmation. Please try again.'
    };
};
