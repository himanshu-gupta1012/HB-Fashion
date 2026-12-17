import './Productcard.css';

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiHeart } from 'react-icons/fi';
import { useCart } from '../Context/useCart';
import { useWishlist } from '../Context/useWishlist';
import { getStockStatusMeta } from '../utils/productStock';

const Productcard = ({ product }) => {
    const { addToCart } = useCart();
    const { isInWishlist, toggleWishlist } = useWishlist();
    const [stockNotice, setStockNotice] = useState('');

    const wishlisted = isInWishlist(product.id);
    const stockMeta = getStockStatusMeta(product);
    const isOutOfStock = stockMeta?.available === 0;
    const productUrl = `/product/${product.id}`;

    const handleAddToCart = (e) => {
        e.stopPropagation();
        if (isOutOfStock) return;

        const result = addToCart(product);
        if (result && result.ok === false) {
            setStockNotice(result.message || 'Stock limit reached.');
        } else if (stockNotice) {
            setStockNotice('');
        }
    };

    const handleWishlistToggle = (e) => {
        e.stopPropagation();
        toggleWishlist(product);
    };

    return (
        <article className="product-card">

            <div className="product-image">

                <button
                    type="button"
                    className={`product-wishlist-btn${wishlisted ? ' is-active' : ''}`}
                    onClick={handleWishlistToggle}
                    aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
                    aria-pressed={wishlisted}
                >
                    <FiHeart aria-hidden="true" />
                </button>

                {product.discount && (
                    <span className="discount">
                        {product.discount}
                    </span>
                )}

                <Link
                    to={productUrl}
                    className="product-image-link"
                    tabIndex={-1}
                    aria-hidden="true"
                >
                    <img src={product.image} alt="" />
                </Link>

            </div>

            <div className="product-info">

                <h3>
                    <Link to={productUrl} className="product-title-link">
                        {product.name}
                    </Link>
                </h3>

                <p>{product.category}</p>

                {stockMeta && (
                    <span className={`product-stock-badge is-${stockMeta.tone}`}>
                        {stockMeta.shortLabel}
                    </span>
                )}

                <div className="price">
                    <strong>₹{product.price}</strong>
                    {product.oldPrice > product.price && (
                        <del>₹{product.oldPrice}</del>
                    )}
                </div>

                <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    className={isOutOfStock ? 'is-disabled' : ''}
                    aria-label={
                        isOutOfStock
                            ? `${product.name} is out of stock`
                            : `Add ${product.name} to cart`
                    }
                >
                    {isOutOfStock ? 'Out of Stock' : 'Add To Cart'}
                </button>

                {stockNotice && (
                    <p className="product-card-stock-notice" role="status">
                        {stockNotice}
                    </p>
                )}

            </div>

        </article>
    );
};

export default Productcard;
