import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../Context/useCart';
import { useAuth } from '../../Context/useAuth';
import { INDIAN_STATES, getCitiesByState } from '../../data/indianLocations';
import { fetchSavedAddresses } from '../../utils/addressApi';
import {
    getDefaultOrFirstAddress,
    mapSavedAddressToCheckoutForm
} from '../../utils/addressHelpers';
import { getCartItemKey } from '../../utils/cartHelpers';
import {
    submitCheckoutOrder,
    submitRazorpayCheckout
} from '../../utils/checkoutHelpers';
import { buildOrderSuccessUrl } from '../../utils/orderSuccessHelpers';
import CustomSelect from '../../Components/CustomSelect';
import '../CHECKOUT/Checkout.css';

const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

const createPaymentIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `hb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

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
    const [savedAddresses, setSavedAddresses] = useState([]);
    const [loadingSavedAddresses, setLoadingSavedAddresses] = useState(Boolean(token));
    const [selectedAddressId, setSelectedAddressId] = useState('new');
    const [paymentMethod, setPaymentMethod] = useState('COD');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [stockConflict, setStockConflict] = useState(null);
    const [unverifiedRazorpayNotice, setUnverifiedRazorpayNotice] = useState(null);

    const hasEditedAddressRef = useRef(false);
    const submittingRef = useRef(false);
    const userRef = useRef(user);

    useEffect(() => {
        userRef.current = user;
    }, [user]);

    useEffect(() => {
        if (!token) {
            return undefined;
        }

        const controller = new AbortController();

        const run = async () => {
            try {
                const data = await fetchSavedAddresses(token, { signal: controller.signal });
                if (controller.signal.aborted) return;

                const list = Array.isArray(data?.addresses) ? data.addresses : [];
                setSavedAddresses(list);

                if (list.length > 0 && !hasEditedAddressRef.current) {
                    const preferred = getDefaultOrFirstAddress(list);
                    if (preferred) {
                        setSelectedAddressId(preferred.id);
                        setFormData((prev) =>
                            mapSavedAddressToCheckoutForm(preferred, userRef.current, prev)
                        );
                    }
                }
            } catch (err) {
                if (err?.name === 'AbortError' || controller.signal.aborted) {
                    return;
                }
                if (err?.status === 401) {
                    logout();
                    clearLoggingOut();
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoadingSavedAddresses(false);
                }
            }
        };

        run();

        return () => {
            controller.abort();
        };
    }, [token, logout, clearLoggingOut]);

    const shippingCharge = 0;
    const estimatedTotal = totalPrice + shippingCharge;

    const availableCities = getCitiesByState(formData.state);

    const handleChange = (e) => {
        hasEditedAddressRef.current = true;
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
    };

    const handleStateChange = (e) => {
        hasEditedAddressRef.current = true;
        setFormData({
            ...formData,
            state: e.target.value,
            city: ''
        });
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
    };

    const handleSelectSavedAddress = (address) => {
        if (!address || loading) return;
        hasEditedAddressRef.current = true;
        setSelectedAddressId(address.id);
        setFormData((prev) => mapSavedAddressToCheckoutForm(address, user, prev));
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
    };

    const handleSelectNewAddress = () => {
        if (loading) return;
        hasEditedAddressRef.current = true;
        setSelectedAddressId('new');
        setFormData((prev) => mapSavedAddressToCheckoutForm(null, user, prev));
        if (error) setError('');
        if (stockConflict) setStockConflict(null);
        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading || submittingRef.current) return;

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

        const basePayload = {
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
            }
        };

        setError('');
        setStockConflict(null);
        setUnverifiedRazorpayNotice(null);
        submittingRef.current = true;
        setLoading(true);

        try {
            const result =
                paymentMethod === 'RAZORPAY'
                    ? await submitRazorpayCheckout({
                          cartItems,
                          token,
                          user,
                          orderPayload: {
                              ...basePayload,
                              idempotencyKey: createPaymentIdempotencyKey()
                          },
                          syncCartStock,
                          clearCart
                      })
                    : await submitCheckoutOrder({
                          cartItems,
                          token,
                          orderPayload: {
                              ...basePayload,
                              paymentMethod: 'COD'
                          },
                          syncCartStock,
                          clearCart
                      });

            if (result.unauthorized) {
                logout();
                clearLoggingOut();
                return;
            }

            if (!result.ok) {
                if (result.unverifiedDemo) {
                    setUnverifiedRazorpayNotice({
                        paymentId: result.paymentId || null,
                        message: result.message
                    });
                } else if (result.conflictDetails) {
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
            submittingRef.current = false;
            setLoading(false);
        }
    };

    return (
        <div className="checkout-page">

            <h1>Checkout</h1>

            <div className="checkout-container">

                <form className="checkout-form" onSubmit={handleSubmit}>
                    <h2>Shipping Details</h2>

                    {token && loadingSavedAddresses && (
                        <p className="checkout-saved-loading" role="status" aria-live="polite">
                            Loading saved addresses...
                        </p>
                    )}

                    {token && savedAddresses.length > 0 && (
                        <div
                            className="checkout-saved-addresses"
                            role="region"
                            aria-label="Saved shipping addresses"
                        >
                            <div className="checkout-saved-header">
                                <h3>Saved Addresses</h3>
                                <Link to="/profile" className="checkout-manage-addresses-link">
                                    Manage Addresses
                                </Link>
                            </div>

                            <div className="checkout-saved-grid">
                                {savedAddresses.map((address) => {
                                    const isSelected = selectedAddressId === address.id;
                                    return (
                                        <label
                                            key={address.id}
                                            className={`checkout-saved-card${isSelected ? ' is-selected' : ''}`}
                                        >
                                            <input
                                                type="radio"
                                                name="savedAddressOption"
                                                value={address.id}
                                                checked={isSelected}
                                                onChange={() => handleSelectSavedAddress(address)}
                                                disabled={loading}
                                            />
                                            <span className="checkout-saved-card-body">
                                                <span className="checkout-saved-card-badges">
                                                    <span className="checkout-saved-type-pill">
                                                        {address.addressType}
                                                    </span>
                                                    {address.isDefault && (
                                                        <span className="checkout-saved-default-pill">
                                                            Default
                                                        </span>
                                                    )}
                                                </span>
                                                <strong>{address.fullName}</strong>
                                                <span>
                                                    {address.addressLine}
                                                    {address.landmark ? `, ${address.landmark}` : ''}
                                                </span>
                                                <span>
                                                    {address.city}, {address.state} – {address.pincode}
                                                </span>
                                                <span className="checkout-saved-phone">
                                                    Phone: {address.phone}
                                                </span>
                                            </span>
                                        </label>
                                    );
                                })}

                                <label
                                    className={`checkout-saved-card is-new-option${selectedAddressId === 'new' ? ' is-selected' : ''}`}
                                >
                                    <input
                                        type="radio"
                                        name="savedAddressOption"
                                        value="new"
                                        checked={selectedAddressId === 'new'}
                                        onChange={handleSelectNewAddress}
                                        disabled={loading}
                                    />
                                    <span className="checkout-saved-card-body">
                                        <strong>Use a New Address</strong>
                                        <span>
                                            Enter a one-time shipping address below without saving it
                                            to your profile.
                                        </span>
                                    </span>
                                </label>
                            </div>
                        </div>
                    )}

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
                        <div className="payment-options-list" role="radiogroup" aria-label="Payment method">
                            <label
                                className={`payment-option${paymentMethod === 'COD' ? ' is-selected' : ''}`}
                            >
                                <input
                                    type="radio"
                                    name="paymentMethod"
                                    value="COD"
                                    checked={paymentMethod === 'COD'}
                                    onChange={() => {
                                        setPaymentMethod('COD');
                                        if (error) setError('');
                                        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
                                    }}
                                    disabled={loading}
                                />
                                <span className="payment-option-copy">
                                    <strong>Cash on Delivery (COD)</strong>
                                    <span>Pay with cash when your order is delivered</span>
                                </span>
                            </label>

                            <label
                                className={`payment-option${paymentMethod === 'RAZORPAY' ? ' is-selected' : ''}`}
                            >
                                <input
                                    type="radio"
                                    name="paymentMethod"
                                    value="RAZORPAY"
                                    checked={paymentMethod === 'RAZORPAY'}
                                    onChange={() => {
                                        setPaymentMethod('RAZORPAY');
                                        if (error) setError('');
                                        if (unverifiedRazorpayNotice) setUnverifiedRazorpayNotice(null);
                                    }}
                                    disabled={loading}
                                />
                                <span className="payment-option-copy">
                                    <strong>
                                        Online Payment (Razorpay){' '}
                                        <span className="payment-test-badge">Test Mode</span>
                                    </strong>
                                    <span>
                                        Pay securely using Razorpay Test Mode (UPI, Card, Netbanking)
                                    </span>
                                </span>
                            </label>
                        </div>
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

                    {unverifiedRazorpayNotice && (
                        <div className="checkout-razorpay-unverified" role="status" aria-live="polite">
                            <strong>
                                Razorpay Test Checkout Preview Completed (Unverified)
                            </strong>
                            <p>{unverifiedRazorpayNotice.message}</p>
                            {unverifiedRazorpayNotice.paymentId && (
                                <p className="checkout-razorpay-unverified-id">
                                    Unverified Razorpay Callback Payment ID:{' '}
                                    <code>{unverifiedRazorpayNotice.paymentId}</code>
                                </p>
                            )}
                            <button
                                type="button"
                                className="checkout-switch-cod-btn"
                                onClick={() => {
                                    setPaymentMethod('COD');
                                    setUnverifiedRazorpayNotice(null);
                                }}
                            >
                                Switch to Cash on Delivery (COD)
                            </button>
                        </div>
                    )}

                    {error && (
                        <p className="checkout-error" role="alert">
                            {error}
                        </p>
                    )}

                    <button type="submit" disabled={loading || cartItems.length === 0}>
                        {loading
                            ? paymentMethod === 'RAZORPAY'
                                ? 'Processing Online Payment...'
                                : 'Checking Stock & Placing Order...'
                            : paymentMethod === 'RAZORPAY'
                              ? `Pay ₹${estimatedTotal} Online`
                              : 'Place Order'}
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
