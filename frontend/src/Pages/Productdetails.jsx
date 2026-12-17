import './Productdetails.css';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FiHeart } from 'react-icons/fi';
import CatalogStatus from '../Components/CatalogStatus';
import { useCart } from '../Context/useCart';
import { useWishlist } from '../Context/useWishlist';
import { fetchProductById } from '../utils/productApi';
import { getAvailableSizes, getCategoryRoute } from '../utils/productSizes';
import { getProductQuantityInCart } from '../utils/cartHelpers';
import { getStockStatusMeta } from '../utils/productStock';

const ProductDetailsView = ({ product }) => {
    const sizes =
        Array.isArray(product.sizes) && product.sizes.length > 0
            ? product.sizes
            : getAvailableSizes(product.category);
    const [selectedSize, setSelectedSize] = useState(sizes[0] || '');
    const [quantity, setQuantity] = useState(1);
    const [feedbackState, setFeedbackState] = useState(null); // { kind: 'success' | 'error', message: string }

    const { cartItems, addToCart } = useCart();
    const { isInWishlist, toggleWishlist } = useWishlist();
    const navigate = useNavigate();

    const wishlisted = isInWishlist(product.id);
    const stockMeta = getStockStatusMeta(product);
    const availableStock = stockMeta?.available ?? null;
    const inCartQty = getProductQuantityInCart(cartItems, product.id);
    const remainingStock = availableStock !== null ? Math.max(0, availableStock - inCartQty) : null;
    const isOutOfStock = availableStock === 0;
    const isStockLimitReached = availableStock !== null && remainingStock === 0 && availableStock > 0;
    const maxSelectableQty = remainingStock !== null && remainingStock > 0 ? remainingStock : 1;
    const effectiveQty = availableStock !== null ? Math.min(quantity, maxSelectableQty) : quantity;

    const handleAddToCart = () => {
        if (isOutOfStock || isStockLimitReached) return;

        const productToAdd = selectedSize
            ? { ...product, selectedSize }
            : product;
        const result = addToCart(productToAdd, effectiveQty);
        if (result && result.ok === false) {
            setFeedbackState({
                kind: 'error',
                message: result.message || 'Unable to add more items than available stock.'
            });
            return;
        }

        setQuantity(1);
        setFeedbackState({
            kind: 'success',
            message: `Added ${effectiveQty} ${effectiveQty === 1 ? 'item' : 'items'}${
                selectedSize ? ` (Size ${selectedSize})` : ''
            } to your cart.`
        });
    };

    const handleWishlistToggle = () => {
        const productToSave = selectedSize
            ? { ...product, selectedSize }
            : product;
        toggleWishlist(productToSave);
    };

    return (
        <div className="product-details-wrapper">
            <div className="product-details-breadcrumb">
                <button
                    type="button"
                    className="product-details-back-btn"
                    onClick={() => navigate(-1)}
                >
                    ← Back
                </button>
                <span>/</span>
                <Link to={getCategoryRoute(product.category)}>
                    {product.category}
                </Link>
                <span>/</span>
                <span>{product.name}</span>
            </div>

            <div className="product-details-card">
                <div className="product-details-image">
                    {product.discount && (
                        <span className="product-details-discount">
                            {product.discount}
                        </span>
                    )}
                    <img src={product.image} alt={product.name} />
                </div>

                <div className="product-details-info">
                    <p className="product-details-category">{product.category}</p>
                    <h1>{product.name}</h1>

                    <div className="product-details-price">
                        <strong>₹{product.price}</strong>
                        {product.oldPrice > product.price && (
                            <del>₹{product.oldPrice}</del>
                        )}
                        {product.discount && (
                            <span className="product-details-discount-label">
                                {product.discount}
                            </span>
                        )}
                    </div>

                    {stockMeta && (
                        <div className="product-details-stock-row">
                            <span className={`product-details-stock-badge is-${stockMeta.tone}`}>
                                {stockMeta.label}
                            </span>
                            {inCartQty > 0 && (
                                <span className="product-details-in-cart-note">
                                    {inCartQty} already in your bag
                                </span>
                            )}
                        </div>
                    )}

                    <p className="product-details-description">
                        {product.description}
                    </p>

                    {sizes.length > 0 && (
                        <div className="product-details-section">
                            <span className="product-details-label">
                                Select Size: {selectedSize}
                            </span>
                            <div className="product-details-sizes">
                                {sizes.map((size) => (
                                    <button
                                        key={size}
                                        type="button"
                                        className={selectedSize === size ? 'active' : ''}
                                        onClick={() => {
                                            setSelectedSize(size);
                                            setFeedbackState(null);
                                        }}
                                    >
                                        {size}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="product-details-section">
                        <span className="product-details-label">Quantity</span>
                        <div className="product-details-quantity">
                            <button
                                type="button"
                                aria-label="Decrease quantity"
                                disabled={isOutOfStock || isStockLimitReached || effectiveQty <= 1}
                                onClick={() => {
                                    setQuantity(Math.max(1, effectiveQty - 1));
                                    setFeedbackState(null);
                                }}
                            >
                                -
                            </button>
                            <span>{isOutOfStock ? 0 : effectiveQty}</span>
                            <button
                                type="button"
                                aria-label="Increase quantity"
                                disabled={
                                    isOutOfStock ||
                                    isStockLimitReached ||
                                    (availableStock !== null && effectiveQty >= maxSelectableQty)
                                }
                                onClick={() => {
                                    setQuantity(
                                        availableStock !== null
                                            ? Math.min(maxSelectableQty, effectiveQty + 1)
                                            : effectiveQty + 1
                                    );
                                    setFeedbackState(null);
                                }}
                            >
                                +
                            </button>
                        </div>
                    </div>

                    <div className="product-details-actions">
                        <button
                            type="button"
                            className="product-details-add-btn"
                            onClick={handleAddToCart}
                            disabled={isOutOfStock || isStockLimitReached}
                        >
                            {isOutOfStock
                                ? 'Out of Stock'
                                : isStockLimitReached
                                  ? 'Max Stock in Bag'
                                  : 'Add To Cart'}
                        </button>

                        <Link to="/cart" className="product-details-cart-link">
                            Go To Cart
                        </Link>

                        <button
                            type="button"
                            className={`product-details-wishlist-btn${wishlisted ? ' is-active' : ''}`}
                            onClick={handleWishlistToggle}
                            aria-pressed={wishlisted}
                        >
                            <FiHeart aria-hidden="true" />
                            <span>{wishlisted ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
                        </button>
                    </div>

                    {feedbackState && (
                        <p
                            className={`product-details-feedback${
                                feedbackState.kind === 'error' ? ' is-error' : ''
                            }`}
                            role={feedbackState.kind === 'error' ? 'alert' : 'status'}
                        >
                            {feedbackState.message}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
};

const Productdetails = () => {
    const { id } = useParams();
    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorState, setErrorState] = useState(null);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let active = true;
        const controller = new AbortController();

        const loadProduct = async () => {
            setLoading(true);
            setErrorState(null);
            setProduct(null);

            try {
                const data = await fetchProductById(id, { signal: controller.signal });
                if (!active) return;
                setProduct(data.product);
            } catch (err) {
                if (!active || err?.name === 'AbortError') return;
                if (err.status === 400 || err.status === 404) {
                    setErrorState({
                        kind: 'not_found',
                        message: err.message || 'Product not found'
                    });
                } else {
                    setErrorState({
                        kind: 'error',
                        message: err.message || 'Unable to load product details. Please try again.'
                    });
                }
            } finally {
                if (active && !controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        loadProduct();

        return () => {
            active = false;
            controller.abort();
        };
    }, [id, reloadTick]);

    return (
        <div className="product-details-page">
            {loading ? (
                <CatalogStatus
                    variant="loading"
                    title="Loading Product Details..."
                    message="Fetching product information from H&B Fashion."
                />
            ) : errorState?.kind === 'error' ? (
                <CatalogStatus
                    variant="error"
                    title="Unable to Load Product"
                    message={errorState.message}
                    onRetry={() => setReloadTick((prev) => prev + 1)}
                />
            ) : product ? (
                <ProductDetailsView key={product.id} product={product} />
            ) : (
                <div className="product-not-found">
                    <h2>Product Not Found</h2>
                    <p>
                        Sorry, we could not find the product you are looking for.
                        It may have been moved or does not exist.
                    </p>
                    <Link to="/" className="product-not-found-link">
                        Back to Shopping
                    </Link>
                </div>
            )}
        </div>
    );
};

export default Productdetails;
