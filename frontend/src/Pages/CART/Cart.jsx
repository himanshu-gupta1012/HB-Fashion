import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiAlertTriangle, FiArrowLeft, FiMinus, FiPlus, FiShield, FiShoppingBag, FiTrash2, FiTruck } from 'react-icons/fi';
import { useCart } from '../../Context/useCart';
import {
    getCartItemKey,
    getCartStockIssues,
    getProductQuantityInCart,
    resolveEffectiveProductStock
} from '../../utils/cartHelpers';
import { fetchProductById } from '../../utils/productApi';
import { getStockStatusMeta } from '../../utils/productStock';
import '../CART/Cart.css';

const Cart = () => {
    const {
        cartItems,
        cartCount,
        updateQuantity,
        removeFromCart,
        syncCartStock,
        totalPrice
    } = useCart();

    const navigate = useNavigate();
    const [liveStockById, setLiveStockById] = useState({});
    const [itemNotices, setItemNotices] = useState({});

    const productIdsKey = useMemo(
        () => [...new Set(cartItems.map((item) => String(item.id)))].sort().join(','),
        [cartItems]
    );

    useEffect(() => {
        if (!productIdsKey) {
            return undefined;
        }

        let active = true;
        const controller = new AbortController();
        const uniqueIds = productIdsKey.split(',').filter(Boolean);

        const refreshLiveStock = async () => {
            const results = await Promise.allSettled(
                uniqueIds.map((id) => fetchProductById(id, { signal: controller.signal }))
            );

            if (!active) return;

            const nextStockMap = {};
            results.forEach((result, index) => {
                const productId = uniqueIds[index];
                if (result.status === 'fulfilled' && result.value?.product) {
                    const liveProduct = result.value.product;
                    if (typeof liveProduct.stock === 'number') {
                        nextStockMap[productId] = liveProduct.isActive === false ? 0 : liveProduct.stock;
                    }
                } else if (result.status === 'rejected' && result.reason?.status === 404) {
                    nextStockMap[productId] = 0;
                }
            });

            if (Object.keys(nextStockMap).length > 0) {
                setLiveStockById((prev) => ({ ...prev, ...nextStockMap }));
                syncCartStock(nextStockMap);
            }
        };

        refreshLiveStock();

        return () => {
            active = false;
            controller.abort();
        };
    }, [productIdsKey, syncCartStock]);

    const stockIssues = useMemo(
        () => getCartStockIssues(cartItems, liveStockById),
        [cartItems, liveStockById]
    );

    const handleQuantityChange = (item, action) => {
        const itemKey = getCartItemKey(item.id, item.selectedSize);
        const result = updateQuantity(item.id, action, item.selectedSize, liveStockById);
        if (result && result.ok === false) {
            setItemNotices((prev) => ({
                ...prev,
                [itemKey]: result.message || 'Stock limit reached.'
            }));
        } else {
            setItemNotices((prev) => {
                if (!prev[itemKey]) return prev;
                const next = { ...prev };
                delete next[itemKey];
                return next;
            });
        }
    };

    return (
        <div className="cart-page">
            <div className="cart-wrapper">
                <div className="cart-header">
                    <div>
                        <span className="cart-kicker">H&amp;B FASHION</span>
                        <h1>
                            Shopping Bag{' '}
                            <span className="cart-count-badge">
                                ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                            </span>
                        </h1>
                    </div>

                    <Link to="/" className="cart-continue-top">
                        <FiArrowLeft />
                        <span>Continue Shopping</span>
                    </Link>
                </div>

                {cartItems.length === 0 ? (
                    <div className="cart-empty-state">
                        <div className="cart-empty-icon">
                            <FiShoppingBag />
                        </div>
                        <h2>Your Shopping Bag is Empty</h2>
                        <p>
                            Looks like you have not added any styles yet. Explore our latest
                            collections and find something you love.
                        </p>
                        <button
                            type="button"
                            className="cart-browse-btn"
                            onClick={() => navigate('/')}
                        >
                            Browse Products
                        </button>
                        <div className="cart-empty-links">
                            <Link to="/men">Men</Link>
                            <Link to="/women">Women</Link>
                            <Link to="/shoes">Shoes</Link>
                            <Link to="/accessories">Accessories</Link>
                        </div>
                    </div>
                ) : (
                    <>
                        {stockIssues.length > 0 && (
                            <div className="cart-stock-alert-banner" role="alert">
                                <FiAlertTriangle aria-hidden="true" />
                                <div>
                                    <strong>Stock availability changed</strong>
                                    <p>
                                        Some items in your bag exceed currently available inventory. Please
                                        reduce quantities or remove unavailable items before checkout.
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="cart-layout">
                            <div className="cart-items-list">
                                {cartItems.map((item) => {
                                    const itemKey = getCartItemKey(item.id, item.selectedSize);
                                    const availableStock = resolveEffectiveProductStock(
                                        cartItems,
                                        item.id,
                                        undefined,
                                        liveStockById
                                    );
                                    const stockMeta = getStockStatusMeta(availableStock);
                                    const totalProductQty = getProductQuantityInCart(cartItems, item.id);
                                    const isAtOrOverStock =
                                        availableStock !== null && totalProductQty >= availableStock;
                                    const isOverStock =
                                        availableStock !== null && totalProductQty > availableStock;

                                    return (
                                        <div className="cart-item-card" key={itemKey}>
                                            <Link to={`/product/${item.id}`} className="cart-item-image">
                                                <img src={item.image} alt={item.name} />
                                            </Link>

                                            <div className="cart-item-details">
                                                {item.category && (
                                                    <span className="cart-item-category">{item.category}</span>
                                                )}

                                                <Link to={`/product/${item.id}`} className="cart-item-title">
                                                    <h3>{item.name}</h3>
                                                </Link>

                                                <div className="cart-item-meta">
                                                    {item.selectedSize && (
                                                        <span className="cart-size-pill">
                                                            Size: {item.selectedSize}
                                                        </span>
                                                    )}
                                                    <span className="cart-unit-price">
                                                        ₹{item.price} each
                                                    </span>
                                                    {item.oldPrice && item.oldPrice > item.price && (
                                                        <del className="cart-old-price">₹{item.oldPrice}</del>
                                                    )}
                                                    {stockMeta && (
                                                        <span className={`cart-stock-badge is-${stockMeta.tone}`}>
                                                            {stockMeta.label}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="cart-item-controls">
                                                    <div className="quantity-box" aria-label={`Quantity for ${item.name}`}>
                                                        <button
                                                            type="button"
                                                            aria-label={`Decrease quantity of ${item.name}`}
                                                            disabled={item.quantity <= 1}
                                                            onClick={() => handleQuantityChange(item, 'decrease')}
                                                        >
                                                            <FiMinus />
                                                        </button>

                                                        <span>{item.quantity}</span>

                                                        <button
                                                            type="button"
                                                            aria-label={`Increase quantity of ${item.name}`}
                                                            disabled={isAtOrOverStock}
                                                            onClick={() => handleQuantityChange(item, 'increase')}
                                                        >
                                                            <FiPlus />
                                                        </button>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        className="cart-remove-btn"
                                                        onClick={() => removeFromCart(item.id, item.selectedSize)}
                                                    >
                                                        <FiTrash2 />
                                                        <span>Remove</span>
                                                    </button>
                                                </div>

                                                {isOverStock ? (
                                                    <p className="cart-item-stock-warning" role="alert">
                                                        {availableStock === 0
                                                            ? 'This product is currently out of stock. Please remove it from your bag.'
                                                            : `Only ${availableStock} ${
                                                                  availableStock === 1 ? 'unit' : 'units'
                                                              } available in stock (you have ${totalProductQty} in your bag). Please reduce quantity.`}
                                                    </p>
                                                ) : itemNotices[itemKey] ? (
                                                    <p className="cart-item-stock-notice" role="status">
                                                        {itemNotices[itemKey]}
                                                    </p>
                                                ) : null}
                                            </div>

                                            <div className="cart-item-total">
                                                <span className="cart-item-total-label">Total</span>
                                                <strong>₹{item.price * item.quantity}</strong>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <aside className="cart-summary-card">
                                <h2>Order Summary</h2>

                                <div className="cart-summary-rows">
                                    <div className="cart-summary-row">
                                        <span>
                                            Subtotal ({cartCount} {cartCount === 1 ? 'item' : 'items'})
                                        </span>
                                        <span>₹{totalPrice}</span>
                                    </div>

                                    <div className="cart-summary-row">
                                        <span>Shipping</span>
                                        <span className="cart-shipping-free">Free</span>
                                    </div>
                                </div>

                                <hr />

                                <div className="cart-summary-total">
                                    <span>Total</span>
                                    <strong>₹{totalPrice}</strong>
                                </div>

                                <button
                                    type="button"
                                    className="cart-checkout-btn"
                                    onClick={() => navigate('/checkout')}
                                >
                                    Proceed to Checkout
                                </button>

                                <Link to="/" className="cart-continue-link">
                                    Continue Shopping
                                </Link>

                                <div className="cart-perks">
                                    <div className="cart-perk-item">
                                        <FiTruck />
                                        <span>Free standard shipping across India</span>
                                    </div>
                                    <div className="cart-perk-item">
                                        <FiShield />
                                        <span>Cash on Delivery available at checkout</span>
                                    </div>
                                </div>
                            </aside>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default Cart;
