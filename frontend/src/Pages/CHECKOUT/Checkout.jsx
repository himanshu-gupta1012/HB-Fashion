import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../Context/useCart';
import { useAuth } from '../../Context/useAuth';
import { INDIAN_STATES, getCitiesByState } from '../../data/indianLocations';
import { getCartItemKey } from '../../utils/cartHelpers';
import { submitCheckoutOrder } from '../../utils/checkoutHelpers';
import { buildOrderSuccessUrl } from '../../utils/orderSuccessHelpers';
import CustomSelect from '../../Components/CustomSelect';
import '../CHECKOUT/Checkout.css';

const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

const Checkout = () => {
    const { cartItems, totalPrice, syncCartStock, clearCart } = useCart();
    const { user, token, logout, clearLoggingOut } = useAuth();
    const navigate = useNavigate();

    const [formData, setFormData] = useState({
        name: user?.name || '',
        email: user?.email || '',
        phone: user?.phone || '',
        address: '',
        city: '',
        state: '',
        pincode: ''
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [stockConflict, setStockConflict] = useState(null);

    const shippingCharge = 0;
    const estimatedTotal = totalPrice + shippingCharge;

    const availableCities = getCitiesByState(formData.state);

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
    };

    const handleStateChange = (e) => {
        setFormData({
            ...formData,
            state: e.target.value,
            city: ''
        });
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return;

        if (cartItems.length === 0) {
            setError('Your cart is empty! Add items before placing an order.');
            return;
        }

        if (!formData.state) {
            setError('Please select a state or union territory.');
            return;
        }

        if (!formData.city) {
            setError('Please select a city or district.');
            return;
        }

        const trimmedPincode = formData.pincode.trim();
        if (!PINCODE_REGEX.test(trimmedPincode)) {
            setError('Please provide a valid 6-digit Indian PIN code (cannot start with 0).');
            return;
        }

        const trimmedPayload = {
            items: cartItems.map((item) => ({
                productId: item.id,
                quantity: item.quantity,
                ...(item.selectedSize ? { selectedSize: item.selectedSize } : {})
            })),
            shippingAddress: {
                fullName: formData.name.trim(),
                email: formData.email.trim(),
                phone: formData.phone.trim(),
                address: formData.address.trim(),
                city: formData.city.trim(),
                state: formData.state.trim(),
                pincode: trimmedPincode
            },
            paymentMethod: 'COD'
        };

        setError('');
        setStockConflict(null);
        setLoading(true);

        try {
            const result = await submitCheckoutOrder({
                cartItems,
                token,
                orderPayload: trimmedPayload,
                syncCartStock,
                clearCart
            });

            if (result.unauthorized) {
                logout();
                clearLoggingOut();
                return;
            }

            if (!result.ok) {
                if (result.conflictDetails) {
                    setStockConflict(result.conflictDetails);
                } else {
                    setError(result.message || 'Unable to place order. Please try again.');
                }
                return;
            }

            navigate(buildOrderSuccessUrl(result.order.id), {
                replace: true,
                state: { order: result.order }
            });
        } catch (err) {
            setError(err?.message || 'Unable to place order. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="checkout-page">

            <h1>Checkout</h1>

            <div className="checkout-container">

                <form className="checkout-form" onSubmit={handleSubmit}>
                    <h2>Shipping Details</h2>

                    <label htmlFor="checkout-name" className="sr-only">
                        Full Name
                    </label>
                    <input
                        id="checkout-name"
                        type="text"
                        name="name"
                        placeholder="Full Name"
                        autoComplete="name"
                        value={formData.name}
                        onChange={handleChange}
                        disabled={loading}
                        required
                    />

                    <label htmlFor="checkout-email" className="sr-only">
                        Email Address
                    </label>
                    <input
                        id="checkout-email"
                        type="email"
                        name="email"
                        placeholder="Email Address"
                        autoComplete="email"
                        value={formData.email}
                        onChange={handleChange}
                        disabled={loading}
                        required
                    />

                    <label htmlFor="checkout-phone" className="sr-only">
                        Phone Number
                    </label>
                    <input
                        id="checkout-phone"
                        type="tel"
                        name="phone"
                        placeholder="Phone Number"
                        autoComplete="tel"
                        value={formData.phone}
                        onChange={handleChange}
                        disabled={loading}
                        required
                    />

                    <label htmlFor="checkout-address" className="sr-only">
                        Full Address
                    </label>
                    <textarea
                        id="checkout-address"
                        name="address"
                        placeholder="Full Address"
                        autoComplete="street-address"
                        value={formData.address}
                        onChange={handleChange}
                        disabled={loading}
                        required
                    />

                    <CustomSelect
                        id="checkout-state"
                        name="state"
                        ariaLabel="State or Union Territory"
                        options={INDIAN_STATES}
                        value={formData.state}
                        placeholder="Select State / Union Territory"
                        onChange={handleStateChange}
                        disabled={loading}
                    />

                    <CustomSelect
                        key={formData.state || 'no-state'}
                        id="checkout-city"
                        name="city"
                        ariaLabel="City or District"
                        options={availableCities}
                        value={formData.city}
                        placeholder={formData.state ? 'Select City / District' : 'Select State First'}
                        onChange={handleChange}
                        disabled={loading || !formData.state}
                    />

                    <label htmlFor="checkout-pincode" className="sr-only">
                        6-Digit Indian PIN Code
                    </label>
                    <input
                        id="checkout-pincode"
                        type="text"
                        name="pincode"
                        placeholder="6-Digit Pincode"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        maxLength={6}
                        pattern="[1-9][0-9]{5}"
                        title="Enter a valid 6-digit Indian PIN code (cannot start with 0)"
                        value={formData.pincode}
                        onChange={handleChange}
                        disabled={loading}
                        required
                    />

                    <div className="payment-method-box">
                        <h3>Payment Method</h3>
                        <label className="payment-option">
                            <input type="radio" name="paymentMethod" value="COD" checked readOnly />
                            <span>Cash on Delivery (COD)</span>
                        </label>
                    </div>

                    {stockConflict && (
                        <div className="checkout-stock-conflict" role="alert">
                            <strong>{stockConflict.title}</strong>
                            <p>{stockConflict.summary}</p>
                            {stockConflict.items?.length > 0 && (
                                <ul>
                                    {stockConflict.items.map((item, index) => (
                                        <li key={`${item.productId ?? 'item'}-${index}`}>
                                            <span className="checkout-conflict-name">{item.name}</span>
                                            <span>
                                                Requested: {item.requestedQuantity} | Available:{' '}
                                                {item.availableQuantity}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <Link to="/cart" className="checkout-return-cart-link">
                                Return to Cart to Adjust Quantities
                            </Link>
                        </div>
                    )}

                    {error && (
                        <p className="checkout-error" role="alert">
                            {error}
                        </p>
                    )}

                    <button type="submit" disabled={loading || cartItems.length === 0}>
                        {loading ? 'Checking Stock & Placing Order...' : 'Place Order'}
                    </button>
                </form>

                <div className="order-summary">
                    <h2>Order Summary</h2>

                    {cartItems.length === 0 ? (
                        <div className="checkout-empty-cart">
                            <p>Your cart is currently empty.</p>
                            <Link to="/">Continue Shopping</Link>
                        </div>
                    ) : (
                        <>
                            {cartItems.map((item) => (
                                <div className="summary-item" key={getCartItemKey(item.id, item.selectedSize)}>
                                    <span>
                                        {item.name}
                                        {item.selectedSize ? ` (${item.selectedSize})` : ''} × {item.quantity}
                                    </span>
                                    <span>₹{item.price * item.quantity}</span>
                                </div>
                            ))}

                            <hr />

                            <div className="summary-item">
                                <span>Subtotal</span>
                                <span>₹{totalPrice}</span>
                            </div>

                            <div className="summary-item">
                                <span>Shipping</span>
                                <span>{shippingCharge === 0 ? 'Free' : `₹${shippingCharge}`}</span>
                            </div>

                            <hr />

                            <h3>Total: ₹{estimatedTotal}</h3>
                        </>
                    )}
                </div>

            </div>
        </div>
    );
};

export default Checkout;
