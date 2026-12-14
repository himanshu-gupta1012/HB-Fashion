import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    FiAlertCircle,
    FiArrowLeft,
    FiBox,
    FiCalendar,
    FiCreditCard,
    FiPackage,
    FiRefreshCw,
    FiShoppingBag
} from 'react-icons/fi';
import { useAuth } from '../../Context/useAuth';
import { cancelOrder, fetchMyOrders } from '../../utils/orderApi';
import {
    canCancelOrder,
    formatOrderDate,
    formatPaymentMethod,
    getOrderItemCount,
    getOrderStatusMeta,
    getPaymentStatusMeta
} from '../../utils/orderDisplay';
import './MyOrders.css';

const MyOrders = () => {
    const { token, logout, clearLoggingOut } = useAuth();
    const navigate = useNavigate();

    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [confirmingOrderId, setConfirmingOrderId] = useState(null);
    const [cancellingOrderId, setCancellingOrderId] = useState(null);
    const [actionFeedback, setActionFeedback] = useState(null); // { orderId: string, kind: 'success' | 'error', message: string }

    const loadOrders = useCallback(async () => {
        if (!token) return;

        setLoading(true);
        setError('');

        try {
            const data = await fetchMyOrders(token);
            setOrders(Array.isArray(data?.orders) ? data.orders : []);
        } catch (err) {
            if (err.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setError(err.message || 'Failed to load your orders. Please try again.');
        } finally {
            setLoading(false);
        }
    }, [token, logout, clearLoggingOut]);

    useEffect(() => {
        let active = true;

        const run = async () => {
            if (!token) return;
            setLoading(true);
            setError('');

            try {
                const data = await fetchMyOrders(token);
                if (active) {
                    setOrders(Array.isArray(data?.orders) ? data.orders : []);
                }
            } catch (err) {
                if (!active) return;
                if (err.status === 401) {
                    logout();
                    clearLoggingOut();
                    return;
                }
                setError(err.message || 'Failed to load your orders. Please try again.');
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        run();

        return () => {
            active = false;
        };
    }, [token, logout, clearLoggingOut]);

    const handleViewDetailsClick = (orderId) => {
        if (!orderId) return;
        navigate(`/my-orders/${orderId}`);
    };

    const handleConfirmCancel = async (orderId) => {
        if (!token || !orderId || cancellingOrderId) return;

        setCancellingOrderId(orderId);
        setActionFeedback(null);

        try {
            const data = await cancelOrder(token, orderId);
            if (data?.order) {
                setOrders((prev) =>
                    prev.map((entry) => (entry.id === orderId ? data.order : entry))
                );
            }
            setConfirmingOrderId(null);
            setActionFeedback({
                orderId,
                kind: 'success',
                message: data?.message || 'Order cancelled and stock restored successfully.'
            });

            try {
                const refreshed = await fetchMyOrders(token);
                if (Array.isArray(refreshed?.orders)) {
                    setOrders(refreshed.orders);
                }
            } catch {
                // Keep updated order in state if background refresh fails
            }
        } catch (err) {
            if (err.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setConfirmingOrderId(null);
            setActionFeedback({
                orderId,
                kind: 'error',
                message: err.message || 'Unable to cancel order. Please try again.'
            });
            if (err.status === 409) {
                try {
                    const refreshed = await fetchMyOrders(token);
                    if (Array.isArray(refreshed?.orders)) {
                        setOrders(refreshed.orders);
                    }
                } catch {
                    // Ignore refresh error
                }
            }
        } finally {
            setCancellingOrderId(null);
        }
    };

    return (
        <div className="my-orders-page">
            <div className="my-orders-wrapper">
                <div className="my-orders-header">
                    <div>
                        <span className="my-orders-kicker">H&amp;B FASHION</span>
                        <h1>
                            My Orders{' '}
                            {!loading && !error && (
                                <span className="my-orders-count">
                                    ({orders.length} {orders.length === 1 ? 'order' : 'orders'})
                                </span>
                            )}
                        </h1>
                    </div>

                    <Link to="/" className="my-orders-continue-top">
                        <FiArrowLeft />
                        <span>Continue Shopping</span>
                    </Link>
                </div>

                {loading ? (
                    <div className="my-orders-state-card" role="status" aria-live="polite">
                        <div className="my-orders-spinner" aria-hidden="true" />
                        <h2>Loading Your Orders...</h2>
                        <p>Fetching your order history from H&amp;B Fashion.</p>
                    </div>
                ) : error ? (
                    <div className="my-orders-state-card is-error" role="alert">
                        <div className="my-orders-state-icon is-error">
                            <FiAlertCircle />
                        </div>
                        <h2>Unable to Load Orders</h2>
                        <p>{error}</p>
                        <button
                            type="button"
                            className="my-orders-primary-btn"
                            onClick={loadOrders}
                        >
                            <FiRefreshCw />
                            <span>Try Again</span>
                        </button>
                    </div>
                ) : orders.length === 0 ? (
                    <div className="my-orders-state-card">
                        <div className="my-orders-state-icon">
                            <FiShoppingBag />
                        </div>
                        <h2>No Orders Yet</h2>
                        <p>
                            You have not placed any orders yet. Discover our curated collections and
                            place your first order today.
                        </p>
                        <button
                            type="button"
                            className="my-orders-primary-btn"
                            onClick={() => navigate('/')}
                        >
                            Continue Shopping
                        </button>
                        <div className="my-orders-quick-links">
                            <Link to="/men">Men</Link>
                            <Link to="/women">Women</Link>
                            <Link to="/shoes">Shoes</Link>
                            <Link to="/accessories">Accessories</Link>
                        </div>
                    </div>
                ) : (
                    <div className="my-orders-list">
                        {orders.map((order) => {
                            const orderStatusMeta = getOrderStatusMeta(order.orderStatus);
                            const paymentStatusMeta = getPaymentStatusMeta(order.paymentStatus);
                            const itemCount = getOrderItemCount(order.items);

                            return (
                                <article className="order-card" key={order.id}>
                                    <div className="order-card-top">
                                        <div className="order-card-id">
                                            <span className="order-meta-label">Order Number</span>
                                            <strong>{order.orderNumber}</strong>
                                        </div>

                                        <div className="order-card-date">
                                            <FiCalendar aria-hidden="true" />
                                            <span>{formatOrderDate(order.createdAt)}</span>
                                        </div>

                                        <span className={`order-status-badge tone-${orderStatusMeta.tone}`}>
                                            {orderStatusMeta.label}
                                        </span>
                                    </div>

                                    <div className="order-card-grid">
                                        <div className="order-info-block">
                                            <span className="order-meta-label">
                                                <FiBox aria-hidden="true" /> Items
                                            </span>
                                            <strong className="order-info-value">
                                                {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                            </strong>
                                        </div>

                                        <div className="order-info-block">
                                            <span className="order-meta-label">
                                                <FiCreditCard aria-hidden="true" /> Payment Method
                                            </span>
                                            <strong className="order-info-value">
                                                {formatPaymentMethod(order.paymentMethod)}
                                            </strong>
                                        </div>

                                        <div className="order-info-block">
                                            <span className="order-meta-label">
                                                <FiPackage aria-hidden="true" /> Payment Status
                                            </span>
                                            <span className={`payment-status-pill tone-${paymentStatusMeta.tone}`}>
                                                {paymentStatusMeta.label}
                                            </span>
                                        </div>

                                        <div className="order-info-block order-total-block">
                                            <span className="order-meta-label">Total Amount</span>
                                            <strong className="order-total-amount">
                                                ₹{order.totalAmount}
                                            </strong>
                                        </div>
                                    </div>

                                    {order.gatewayPaymentId && (
                                        <p className="order-card-tx-id">
                                            Transaction ID: <span>{order.gatewayPaymentId}</span>
                                        </p>
                                    )}

                                    <div className="order-card-footer">
                                        <div className="order-card-footer-actions">
                                            <button
                                                type="button"
                                                className="order-view-details-btn"
                                                onClick={() => handleViewDetailsClick(order.id)}
                                            >
                                                View Details
                                            </button>

                                            {canCancelOrder(order) && confirmingOrderId !== order.id && (
                                                <button
                                                    type="button"
                                                    className="order-cancel-btn"
                                                    disabled={Boolean(cancellingOrderId)}
                                                    onClick={() => {
                                                        setActionFeedback(null);
                                                        setConfirmingOrderId(order.id);
                                                    }}
                                                >
                                                    Cancel Order
                                                </button>
                                            )}
                                        </div>

                                        {canCancelOrder(order) && confirmingOrderId === order.id && (
                                            <div
                                                className="order-card-cancel-confirm"
                                                role="region"
                                                aria-label={`Confirm cancellation for order ${order.orderNumber}`}
                                            >
                                                <span>Cancel this order?</span>
                                                <div className="order-card-cancel-confirm-btns">
                                                    <button
                                                        type="button"
                                                        className="order-cancel-confirm-btn"
                                                        disabled={cancellingOrderId === order.id}
                                                        onClick={() => handleConfirmCancel(order.id)}
                                                    >
                                                        {cancellingOrderId === order.id
                                                            ? 'Cancelling...'
                                                            : 'Yes, Cancel'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="order-cancel-keep-btn"
                                                        disabled={cancellingOrderId === order.id}
                                                        onClick={() => setConfirmingOrderId(null)}
                                                    >
                                                        Keep Order
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {actionFeedback?.orderId === order.id && (
                                            <p
                                                className={`order-card-feedback is-${actionFeedback.kind}`}
                                                role={actionFeedback.kind === 'error' ? 'alert' : 'status'}
                                            >
                                                {actionFeedback.message}
                                            </p>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export default MyOrders;
