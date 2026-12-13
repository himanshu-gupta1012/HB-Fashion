import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiHeart, FiShoppingBag, FiTrash2 } from 'react-icons/fi';
import { useWishlist } from '../../Context/useWishlist';
import { useCart } from '../../Context/useCart';
import { fetchProductById } from '../../utils/productApi';
import { getAvailableSizes } from '../../utils/productSizes';
import { getNormalizedStock, getStockStatusMeta } from '../../utils/productStock';
import './Wishlist.css';

const WishlistItemCard = ({ item, liveStock, errorMessage, onRemove, onMoveToCart }) => {
    const sizes =
        Array.isArray(item.sizes) && item.sizes.length > 0
            ? item.sizes
            : getAvailableSizes(item.category);
    const defaultSize =
        item.selectedSize && sizes.includes(item.selectedSize)
            ? item.selectedSize
            : sizes[0] || '';
    const [selectedSize, setSelectedSize] = useState(defaultSize);

    const effectiveStock = liveStock !== undefined ? liveStock : getNormalizedStock(item);
    const stockMeta = getStockStatusMeta(effectiveStock);
    const isOutOfStock = effectiveStock === 0;

    return (
        <article className="wishlist-card">
            <Link to={`/product/${item.id}`} className="wishlist-card-image">
                {item.discount && (
                    <span className="wishlist-discount">{item.discount}</span>
                )}
                <img src={item.image} alt={item.name} />
            </Link>

            <div className="wishlist-card-body">
                {item.category && (
                    <span className="wishlist-card-category">{item.category}</span>
                )}

                <Link to={`/product/${item.id}`} className="wishlist-card-title">
                    <h3>{item.name}</h3>
                </Link>

                <div className="wishlist-card-price">
                    <strong>₹{item.price}</strong>
                    {item.oldPrice && item.oldPrice > item.price && (
                        <del>₹{item.oldPrice}</del>
                    )}
                </div>

                {stockMeta && (
                    <span className={`wishlist-stock-badge is-${stockMeta.tone}`}>
                        {stockMeta.label}
                    </span>
                )}

                {sizes.length > 0 && (
                    <div className="wishlist-size-row">
                        <label htmlFor={`wishlist-size-${item.id}`}>Size:</label>
                        <select
                            id={`wishlist-size-${item.id}`}
                            value={selectedSize}
                            onChange={(e) => setSelectedSize(e.target.value)}
                            disabled={isOutOfStock}
                        >
                            {sizes.map((size) => (
                                <option key={size} value={size}>
                                    {size}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div className="wishlist-card-actions">
                    <button
                        type="button"
                        className="wishlist-move-btn"
                        disabled={isOutOfStock}
                        onClick={() => onMoveToCart(item, selectedSize, effectiveStock)}
                    >
                        <FiShoppingBag aria-hidden="true" />
                        <span>{isOutOfStock ? 'Out of Stock' : 'Move to Cart'}</span>
                    </button>

                    {errorMessage && (
                        <p className="wishlist-move-error" role="alert">
                            {errorMessage}
                        </p>
                    )}

                    <button
                        type="button"
                        className="wishlist-remove-btn"
                        onClick={() => onRemove(item.id)}
                        aria-label={`Remove ${item.name} from wishlist`}
                    >
                        <FiTrash2 aria-hidden="true" />
                        <span>Remove</span>
                    </button>
                </div>
            </div>
        </article>
    );
};

const Wishlist = () => {
    const {
        wishlistItems,
        wishlistCount,
        removeFromWishlist,
        clearWishlist
    } = useWishlist();
    const { addToCart } = useCart();
    const navigate = useNavigate();

    const [liveStockById, setLiveStockById] = useState({});
    const [moveErrors, setMoveErrors] = useState({});

    const wishlistIdsKey = useMemo(
        () => [...new Set(wishlistItems.map((item) => String(item.id)))].sort().join(','),
        [wishlistItems]
    );

    useEffect(() => {
        if (!wishlistIdsKey) {
            return undefined;
        }

        let active = true;
        const controller = new AbortController();
        const uniqueIds = wishlistIdsKey.split(',').filter(Boolean);

        const refreshStock = async () => {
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
            }
        };

        refreshStock();

        return () => {
            active = false;
            controller.abort();
        };
    }, [wishlistIdsKey]);

    const handleMoveToCart = (item, chosenSize, effectiveStock) => {
        if (effectiveStock === 0) {
            setMoveErrors((prev) => ({
                ...prev,
                [item.id]: `"${item.name}" is currently out of stock.`
            }));
            return;
        }

        const productToAdd = {
            ...item,
            ...(chosenSize ? { selectedSize: chosenSize } : {}),
            ...(effectiveStock !== null && effectiveStock !== undefined ? { stock: effectiveStock } : {})
        };

        const result = addToCart(productToAdd, 1);
        if (result && result.ok === false) {
            setMoveErrors((prev) => ({
                ...prev,
                [item.id]: result.message || 'Unable to move item to cart.'
            }));
            return;
        }

        setMoveErrors((prev) => {
            if (!prev[item.id]) return prev;
            const next = { ...prev };
            delete next[item.id];
            return next;
        });
        removeFromWishlist(item.id);
    };

    return (
        <div className="wishlist-page">
            <div className="wishlist-wrapper">
                <div className="wishlist-header">
                    <div>
                        <span className="wishlist-kicker">H&amp;B FASHION</span>
                        <h1>
                            My Wishlist{' '}
                            <span className="wishlist-count-badge">
                                ({wishlistCount} {wishlistCount === 1 ? 'item' : 'items'})
                            </span>
                        </h1>
                    </div>

                    <div className="wishlist-header-actions">
                        {wishlistItems.length > 0 && (
                            <button
                                type="button"
                                className="wishlist-clear-btn"
                                onClick={clearWishlist}
                            >
                                Clear Wishlist
                            </button>
                        )}
                        <Link to="/" className="wishlist-continue-top">
                            <FiArrowLeft aria-hidden="true" />
                            <span>Continue Shopping</span>
                        </Link>
                    </div>
                </div>

                {wishlistItems.length === 0 ? (
                    <div className="wishlist-empty-state">
                        <div className="wishlist-empty-icon">
                            <FiHeart aria-hidden="true" />
                        </div>
                        <h2>Your Wishlist is Empty</h2>
                        <p>
                            Save your favorite outfits, footwear, and accessories here so you can
                            revisit and add them to your bag anytime.
                        </p>
                        <button
                            type="button"
                            className="wishlist-browse-btn"
                            onClick={() => navigate('/')}
                        >
                            Browse Products
                        </button>
                        <div className="wishlist-empty-links">
                            <Link to="/men">Men</Link>
                            <Link to="/women">Women</Link>
                            <Link to="/shoes">Shoes</Link>
                            <Link to="/accessories">Accessories</Link>
                        </div>
                    </div>
                ) : (
                    <div className="wishlist-grid">
                        {wishlistItems.map((item) => (
                            <WishlistItemCard
                                key={item.id}
                                item={item}
                                liveStock={liveStockById[String(item.id)]}
                                errorMessage={moveErrors[item.id] || ''}
                                onRemove={removeFromWishlist}
                                onMoveToCart={handleMoveToCart}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default Wishlist;
