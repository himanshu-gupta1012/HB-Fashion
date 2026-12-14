import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { FaCheckCircle } from 'react-icons/fa';
import { FiAlertCircle, FiLock, FiRefreshCw, FiShoppingBag } from 'react-icons/fi';
import { useAuth } from '../../Context/useAuth';
import { fetchOrderById } from '../../utils/orderApi';
import {
    formatPaymentMethod,
    getOrderStatusMeta,
    getPaymentStatusMeta
} from '../../utils/orderDisplay';
import {
    classifyOrderSuccessError,
    extractOrderSuccessId
} from '../../utils/orderSuccessHelpers';
import '../ORDER-SUCCESS/OrderSuccess.css';

const OrderSuccess = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { id: paramOrderId } = useParams();
    const { token, logout, clearLoggingOut } = useAuth();

    const stateOrder = location.state?.order || null;
    const orderId = stateOrder?.id || extractOrderSuccessId(paramOrderId, location.search);

    const [recoveredOrder, setRecoveredOrder] = useState(null);
    const [loading, setLoading] = useState(() => Boolean(!stateOrder && orderId && token));
    const [errorState, setErrorState] = useState(null);

    const order = stateOrder || recoveredOrder;
    const isLoading = loading && !stateOrder && Boolean(orderId) && Boolean(token);

    const loadOrder = useCallback(async () => {
        if (stateOrder || !orderId || !token) return;

        setLoading(true);
        setErrorState(null);

        try {
            const data = await fetchOrderById(token, orderId);
            if (!data?.order) {
                setErrorState({
                    kind: 'not_found',
                    message: 'Order confirmation details could not be found.'
                });
                return;
            }
            setRecoveredOrder(data.order);
        } catch (err) {
            if (err.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setErrorState(classifyOrderSuccessError(err));
        } finally {
            setLoading(false);
        }
    }, [stateOrder, orderId, token, logout, clearLoggingOut]);

    useEffect(() => {
        if (stateOrder || !orderId || !token) {
            return undefined;
        }

        let active = true;

        const run = async () => {
            setLoading(true);
            setErrorState(null);

            try {
                const data = await fetchOrderById(token, orderId);
                if (!active) return;

                if (!data?.order) {
                    setErrorState({
                        kind: 'not_found',
                        message: 'Order confirmation details could not be found.'
                    });
                    return;
                }
                setRecoveredOrder(data.order);
            } catch (err) {
                if (!active) return;
                if (err.status === 401) {
                    logout();
                    clearLoggingOut();
                    return;
                }
                setErrorState(classifyOrderSuccessError(err));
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
    }, [stateOrder, orderId, token, logout, clearLoggingOut]);

    if (isLoading) {
        return (
            <div className="success-page">
                <div className="success-state-card" role="status" aria-live="polite">
                    <div className="success-spinner" aria-hidden="true" />
                    <h1>Loading Order Confirmation...</h1>
                    <p className="success-subtitle">
                        Fetching your order details from H&amp;B Fashion.
                    </p>
                </div>
            </div>
        );
    }

    if (errorState) {
        return (
            <div className="success-page">
                <div className="success-state-card is-error" role="alert">
                    <div className="success-state-icon is-error">
                        {errorState.kind === 'forbidden' ? (
                            <FiLock />
                        ) : errorState.kind === 'not_found' ? (
                            <FiShoppingBag />
                        ) : (
                            <FiAlertCircle />
                        )}
                    </div>
                    <h1>
                        {errorState.kind === 'forbidden'
                            ? 'Access Denied'
                            : errorState.kind === 'not_found'
                              ? 'Order Not Found'
                              : 'Unable to Load Order'}
                    </h1>
                    <p className="success-subtitle">{errorState.message}</p>
                    <div className="success-actions">
                        {errorState.kind === 'error' && (
                            <button
                                type="button"
                                className="success-primary-btn"
                                onClick={loadOrder}
                            >
                                <FiRefreshCw />
                                <span>Try Again</span>
                            </button>
                        )}
                        <button
                            type="button"
                            className="success-primary-btn"
                            onClick={() => navigate('/my-orders')}
                        >
                            My Orders
                        </button>
                        <button
                            type="button"
                            className="success-secondary-btn"
                            onClick={() => navigate('/')}
                        >
                            Continue Shopping
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="success-page">
                <div className="success-state-card">
                    <div className="success-state-icon">
                        <FiShoppingBag />
                    </div>
                    <h1>Order Confirmation Unavailable</h1>
                    <p className="success-subtitle">
                        No recent order details were found for this page. You can view all of your
                        placed orders in My Orders.
                    </p>
                    <div className="success-actions">
                        <button
                            type="button"
                            className="success-primary-btn"
                            onClick={() => navigate('/my-orders')}
                        >
                            My Orders
                        </button>
                        <button
                            type="button"
                            className="success-secondary-btn"
                            onClick={() => navigate('/')}
                        >
                            Continue Shopping
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="success-page">

            <FaCheckCircle className="success-icon" />

            <h1>Order Placed Successfully!</h1>

            <p className="success-subtitle">
                Thank you for shopping with H&amp;B Fashion.
                Your order has been received.
            </p>

            <div className="success-order-card">
                <div className="success-order-header">
                    <div>
                        <span className="success-label">Order Number</span>
                        <strong>{order.orderNumber}</strong>
                    </div>
                    <div className="success-badges">
                        <span className="success-badge">
                            {getOrderStatusMeta(order.orderStatus).label}
                        </span>
                        <span className="success-badge">
                            {formatPaymentMethod(order.paymentMethod)}
                        </span>
                        <span className="success-badge">
                            Payment: {getPaymentStatusMeta(order.paymentStatus).label}
                        </span>
                    </div>
                </div>

                {order.gatewayPaymentId && (
                    <p className="success-subtitle" style={{ marginBottom: '16px', fontSize: '13.5px' }}>
                        Transaction ID: <strong>{order.gatewayPaymentId}</strong>
                    </p>
                )}

                <div className="success-order-grid">
                    <div className="success-section">
                        <h3>Shipping Address</h3>
                        <p>{order.shippingAddress?.fullName}</p>
                        <p>{order.shippingAddress?.address}</p>
                        <p>
                            {order.shippingAddress?.city}
                            {order.shippingAddress?.state ? `, ${order.shippingAddress.state}` : ''} -{' '}
                            {order.shippingAddress?.pincode}
                        </p>
                        <p>Phone: {order.shippingAddress?.phone}</p>
                        <p>Email: {order.shippingAddress?.email}</p>
                    </div>

                    <div className="success-section">
                        <h3>Order Summary</h3>
                        {order.items?.map((item, idx) => (
                            <div
                                className="success-line-item"
                                key={`${item.productId}-${item.selectedSize || 'std'}-${idx}`}
                            >
                                <span>
                                    {item.name}
                                    {item.selectedSize ? ` (${item.selectedSize})` : ''} × {item.quantity}
                                </span>
                                <span>₹{item.lineTotal}</span>
                            </div>
                        ))}
                        <hr />
                        <div className="success-line-item">
                            <span>Subtotal</span>
                            <span>₹{order.subtotal}</span>
                        </div>
                        <div className="success-line-item">
                            <span>Shipping</span>
                            <span>{order.shippingCharge === 0 ? 'Free' : `₹${order.shippingCharge}`}</span>
                        </div>
                        <div className="success-line-item success-total">
                            <strong>Total Amount</strong>
                            <strong>₹{order.totalAmount}</strong>
                        </div>
                    </div>
                </div>
            </div>

            <div className="success-actions">
                {order.id && (
                    <button
                        type="button"
                        className="success-primary-btn"
                        onClick={() => navigate(`/my-orders/${order.id}`)}
                    >
                        View Order
                    </button>
                )}
                <button
                    type="button"
                    className="success-secondary-btn"
                    onClick={() => navigate('/my-orders')}
                >
                    My Orders
                </button>
                <button
                    type="button"
                    className="success-secondary-btn"
                    onClick={() => navigate('/')}
                >
                    Continue Shopping
                </button>
            </div>

        </div>
    );
};

export default OrderSuccess;
