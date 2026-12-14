const ORDER_STATUS_META = {
    placed: { label: 'Placed', tone: 'placed' },
    confirmed: { label: 'Processing', tone: 'confirmed' },
    shipped: { label: 'Shipped', tone: 'shipped' },
    delivered: { label: 'Delivered', tone: 'delivered' },
    cancelled: { label: 'Cancelled', tone: 'cancelled' }
};

const PAYMENT_STATUS_META = {
    pending: { label: 'Pending', tone: 'pending' },
    paid: { label: 'Paid', tone: 'paid' },
    failed: { label: 'Failed', tone: 'failed' },
    refund_pending: { label: 'Refund Pending', tone: 'refund-pending' },
    refunded: { label: 'Refunded', tone: 'refunded' }
};

export const CANCELLABLE_ORDER_STATUSES = ['placed', 'confirmed'];

export const canCancelOrder = (orderOrStatus) => {
    const rawStatus =
        typeof orderOrStatus === 'string'
            ? orderOrStatus
            : orderOrStatus?.orderStatus;
    const normalized = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
    return CANCELLABLE_ORDER_STATUSES.includes(normalized);
};

export const getOrderStatusMeta = (status) => {
    const key = typeof status === 'string' ? status.trim().toLowerCase() : '';
    return ORDER_STATUS_META[key] || { label: 'Placed', tone: 'placed' };
};

export const getPaymentStatusMeta = (status) => {
    const key = typeof status === 'string' ? status.trim().toLowerCase() : '';
    return PAYMENT_STATUS_META[key] || { label: 'Pending', tone: 'pending' };
};

export const formatPaymentMethod = (method) => {
    if (typeof method !== 'string') return 'Cash on Delivery';
    const normalized = method.trim().toUpperCase();
    if (normalized === 'COD') return 'Cash on Delivery (COD)';
    if (normalized === 'RAZORPAY') return 'Online Payment (Razorpay)';
    return normalized;
};

export const getOrderItemCount = (items) => {
    if (!Array.isArray(items) || items.length === 0) return 0;
    return items.reduce((sum, item) => sum + (Number(item?.quantity) || 1), 0);
};

export const formatOrderDate = (isoString) => {
    if (!isoString) return 'N/A';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'N/A';

    return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(date);
};
