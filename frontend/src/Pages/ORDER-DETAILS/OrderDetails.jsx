import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
    FiAlertCircle,
    FiArrowLeft,
    FiCalendar,
    FiCreditCard,
    FiLock,
    FiMapPin,
    FiPackage,
    FiRefreshCw,
    FiShoppingBag
} from 'react-icons/fi';
import { useAuth } from '../../Context/useAuth';
import { cancelOrder, fetchOrderById } from '../../utils/orderApi';
import {
    canCancelOrder,
    formatOrderDate,
    formatPaymentMethod,
    getOrderItemCount,
    getOrderStatusMeta,
    getPaymentStatusMeta
} from '../../utils/orderDisplay';
import './OrderDetails.css';

const OrderDetails = () => {
    const { id } = useParams();
    const { token, logout, clearLoggingOut } = useAuth();
    const navigate = useNavigate();

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorState, setErrorState] = useState(null); // { kind: 'not_found' | 'forbidden' | 'error', message: string }
    const [confirmCancel, setConfirmCancel] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [cancelFeedback, setCancelFeedback] = useState(null); // { kind: 'success' | 'error', message: string }

    const classifyOrderError = (err) => {
        if (err.status === 400 || err.status === 404) {
            return {
                kind: 'not_found',
                message: err.message || 'We could not find the requested order.'
            };
        }
        if (err.status === 403) {
            return {
                kind: 'forbidden',
                message: 'You do not have permission to view this order.'
            };
        }
        return {
            kind: 'error',
            message: err.message || 'Unable to load order details. Please try again.'
        };
    };

    const loadOrder = useCallback(async () => {
        if (!token || !id) return;

        setLoading(true);
        setErrorState(null);

        try {
            const data = await fetchOrderById(token, id);
            if (!data?.order) {
                setErrorState({
                    kind: 'not_found',
                    message: 'Order details were not found.'
                });
                return;
            }
            setOrder(data.order);
        } catch (err) {
            if (err.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setErrorState(classifyOrderError(err));
        } finally {
            setLoading(false);
        }
    }, [token, id, logout, clearLoggingOut]);

    useEffect(() => {
        let active = true;

        const run = async () => {
            if (!token || !id) return;

            setLoading(true);
            setErrorState(null);
            setOrder(null);
            setConfirmCancel(false);
            setCancelFeedback(null);

            try {
                const data = await fetchOrderById(token, id);
                if (!active) return;

                if (!data?.order) {
                    setErrorState({
                        kind: 'not_found',
                        message: 'Order details were not found.'
                    });
                    return;
                }
                setOrder(data.order);
            } catch (err) {
                if (!active) return;
                if (err.status === 401) {
                    logout();
                    clearLoggingOut();
                    return;
                }
                setErrorState(classifyOrderError(err));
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
    }, [token, id, logout, clearLoggingOut]);

    const orderStatusMeta = order ? getOrderStatusMeta(order.orderStatus) : null;
    const paymentStatusMeta = order ? getPaymentStatusMeta(order.paymentStatus) : null;
    const itemCount = order ? getOrderItemCount(order.items) : 0;
    const isOrderCancellable = canCancelOrder(order);

    const handleConfirmCancel = async () => {
        if (!token || !order?.id || cancelling) return;

        setCancelling(true);
        setCancelFeedback(null);

        try {
            const data = await cancelOrder(token, order.id);
            if (data?.order) {
                setOrder(data.order);
            }
            setConfirmCancel(false);
            setCancelFeedback({
                kind: 'success',
                message: data?.message || 'Order cancelled and stock restored successfully.'
            });

            try {
                const refreshed = await fetchOrderById(token, order.id);
                if (refreshed?.order) {
                    setOrder(refreshed.order);
                }
            } catch {
                // Keep updated order returned from cancelOrder if follow-up refresh fails
            }
        } catch (err) {
            if (err.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setConfirmCancel(false);
            setCancelFeedback({
                kind: 'error',
                message: err.message || 'Unable to cancel this order. Please try again.'
            });
            if (err.status === 409) {
                try {
                    const refreshed = await fetchOrderById(token, order.id);
                    if (refreshed?.order) {
                        setOrder(refreshed.order);
                    }
                } catch {
                    // Ignore refresh failure
                }
            }
        } finally {
            setCancelling(false);
        }
    };

    return (
        <div className="order-details-page">
            <div className="order-details-wrapper">
                <div className="order-details-header">
                    <div>
                        <span className="order-details-kicker">H&amp;B FASHION</span>
                        <h1>Order Details</h1>
                    </div>

                    <Link to="/my-orders" className="order-details-back-link">
                        <FiArrowLeft />
                        <span>Back to My Orders</span>
                    </Link>
                </div>

                {loading ? (
                    <div className="order-details-state-card" role="status" aria-live="polite">
                        <div className="order-details-spinner" aria-hidden="true" />
                        <h2>Loading Order Details...</h2>
                        <p>Fetching your order summary and items from H&amp;B Fashion.</p>
                    </div>
                ) : errorState ? (
                    <div className="order-details-state-card is-error" role="alert">
                        <div className="order-details-state-icon">
                            {errorState.kind === 'forbidden' ? (
                                <FiLock />
                            ) : errorState.kind === 'not_found' ? (
                                <FiShoppingBag />
                            ) : (
                                <FiAlertCircle />
                            )}
                        </div>
                        <h2>
                            {errorState.kind === 'forbidden'
                                ? 'Access Denied'
                                : errorState.kind === 'not_found'
                                  ? 'Order Not Found'
                                  : 'Unable to Load Order'}
                        </h2>
                        <p>{errorState.message}</p>
                        <div className="order-details-state-actions">
                            {errorState.kind === 'error' && (
                                <button
                                    type="button"
                                    className="order-details-action-btn"
                                    onClick={loadOrder}
                                >
                                    <FiRefreshCw />
                                    <span>Try Again</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="order-details-action-btn"
                                onClick={() => navigate('/my-orders')}
                            >
                                Back to My Orders
                            </button>
                        </div>
                    </div>
                ) : order ? (
                    <div className="order-details-content">
                        {/* Order Information */}
                        <section className="order-details-card">
                            <div className="order-info-header">
                                <div>
                                    <span className="order-detail-label">Order Number</span>
                                    <h2 className="order-detail-number">{order.orderNumber}</h2>
                                </div>

                                <span className={`order-status-badge tone-${orderStatusMeta.tone}`}>
                                    {orderStatusMeta.label}
                                </span>
                            </div>

                            <div className="order-info-grid">
                                <div className="order-info-cell">
                                    <span className="order-detail-label">
                                        <FiCalendar aria-hidden="true" /> Order Date
                                    </span>
                                    <strong>{formatOrderDate(order.createdAt)}</strong>
                                </div>

                                <div className="order-info-cell">
                                    <span className="order-detail-label">
                                        <FiCreditCard aria-hidden="true" /> Payment Method
                                    </span>
                                    <strong>{formatPaymentMethod(order.paymentMethod)}</strong>
                                </div>

                                <div className="order-info-cell">
                                    <span className="order-detail-label">
                                        <FiPackage aria-hidden="true" /> Payment Status
                                    </span>
                                    <span className={`payment-status-pill tone-${paymentStatusMeta.tone}`}>
                                        {paymentStatusMeta.label}
                                    </span>
                                </div>

                                <div className="order-info-cell">
                                    <span className="order-detail-label">Total Items</span>
                                    <strong>
                                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                    </strong>
                                </div>

                                {order.gatewayPaymentId && (
                                    <div className="order-info-cell">
                                        <span className="order-detail-label">Transaction ID</span>
                                        <strong className="order-transaction-id">
                                            {order.gatewayPaymentId}
                                        </strong>
                                    </div>
                                )}

                                {order.paidAt && (
                                    <div className="order-info-cell">
                                        <span className="order-detail-label">Paid On</span>
                                        <strong>{formatOrderDate(order.paidAt)}</strong>
                                    </div>
                                )}
                            </div>

                            {(isOrderCancellable || cancelFeedback) && (
                                <div className="order-cancel-bar">
                                    {cancelFeedback && (
                                        <p
                                            className={`order-cancel-feedback is-${cancelFeedback.kind}`}
                                            role={cancelFeedback.kind === 'error' ? 'alert' : 'status'}
                                        >
                                            {cancelFeedback.message}
                                        </p>
                                    )}

                                    {isOrderCancellable && !confirmCancel && (
                                        <button
                                            type="button"
                                            className="order-cancel-trigger-btn"
                                            onClick={() => {
                                                setCancelFeedback(null);
                                                setConfirmCancel(true);
                                            }}
                                            disabled={cancelling}
                                        >
                                            Cancel Order
                                        </button>
                                    )}

                                    {isOrderCancellable && confirmCancel && (
                                        <div className="order-cancel-confirm-box" role="region" aria-label="Confirm order cancellation">
                                            <p>
                                                Are you sure you want to cancel this order? This action cannot be undone.
                                            </p>
                                            <div className="order-cancel-confirm-actions">
                                                <button
                                                    type="button"
                                                    className="order-cancel-confirm-btn"
                                                    onClick={handleConfirmCancel}
                                                    disabled={cancelling}
                                                >
                                                    {cancelling ? 'Cancelling...' : 'Yes, Cancel Order'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="order-cancel-keep-btn"
                                                    onClick={() => setConfirmCancel(false)}
                                                    disabled={cancelling}
                                                >
                                                    Keep Order
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </section>

                        {/* Ordered Products */}
                        <section className="order-details-card">
                            <h2 className="order-section-title">Ordered Products</h2>

                            <div className="order-items-list">
                                {order.items?.map((item, index) => (
                                    <div
                                        className="order-item-row"
                                        key={`${item.productId}-${item.selectedSize || 'std'}-${index}`}
                                    >
                                        <div className="order-item-thumb">
                                            <img src={item.image} alt={item.name} />
                                        </div>

                                        <div className="order-item-meta">
                                            {item.category && (
                                                <span className="order-item-category">
                                                    {item.category}
                                                </span>
                                            )}
                                            <h3>{item.name}</h3>
                                            <div className="order-item-specs">
                                                {item.selectedSize && (
                                                    <span className="order-item-size">
                                                        Size: {item.selectedSize}
                                                    </span>
                                                )}
                                                <span>Qty: {item.quantity}</span>
                                                <span>Unit Price: ₹{item.unitPrice}</span>
                                            </div>
                                        </div>

                                        <div className="order-item-subtotal">
                                            <span className="order-detail-label">Item Subtotal</span>
                                            <strong>₹{item.lineTotal}</strong>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* Shipping Address & Order Summary */}
                        <div className="order-details-bottom-grid">
                            <section className="order-details-card">
                                <h2 className="order-section-title">
                                    <FiMapPin aria-hidden="true" /> Shipping Address
                                </h2>

                                <div className="order-address-block">
                                    <p className="order-address-name">
                                        {order.shippingAddress?.fullName}
                                    </p>
                                    {order.shippingAddress?.phone && (
                                        <p>Phone: {order.shippingAddress.phone}</p>
                                    )}
                                    <p>{order.shippingAddress?.address}</p>
                                    <p>
                                        {order.shippingAddress?.city}
                                        {order.shippingAddress?.state
                                            ? `, ${order.shippingAddress.state}`
                                            : ''}
                                    </p>
                                    <p>PIN Code: {order.shippingAddress?.pincode}</p>
                                </div>
                            </section>

                            <section className="order-details-card">
                                <h2 className="order-section-title">Order Summary</h2>

                                <div className="order-summary-rows">
                                    <div className="order-summary-row">
                                        <span>Subtotal</span>
                                        <span>₹{order.subtotal}</span>
                                    </div>
                                    <div className="order-summary-row">
                                        <span>Shipping Charge</span>
                                        <span
                                            className={
                                                order.shippingCharge === 0
                                                    ? 'order-shipping-free'
                                                    : ''
                                            }
                                        >
                                            {order.shippingCharge === 0
                                                ? 'Free (₹0)'
                                                : `₹${order.shippingCharge}`}
                                        </span>
                                    </div>
                                </div>

                                <hr className="order-summary-divider" />

                                <div className="order-summary-total">
                                    <span>Total Amount</span>
                                    <strong>₹{order.totalAmount}</strong>
                                </div>
                            </section>
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );
};

export default OrderDetails;
