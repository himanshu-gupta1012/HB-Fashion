import { useCallback, useEffect, useState } from 'react';
import { WishlistContext } from './useWishlist';
import {
    addWishlistItem,
    isProductInWishlist,
    readStoredWishlist,
    removeWishlistItem,
    writeStoredWishlist
} from '../utils/wishlistHelpers';

const WishlistProvider = ({ children }) => {
    const [wishlistItems, setWishlistItems] = useState(() => readStoredWishlist());

    useEffect(() => {
        writeStoredWishlist(wishlistItems);
    }, [wishlistItems]);

    const addToWishlist = useCallback((product) => {
        setWishlistItems((prevItems) => addWishlistItem(prevItems, product));
    }, []);

    const removeFromWishlist = useCallback((productId) => {
        setWishlistItems((prevItems) => removeWishlistItem(prevItems, productId));
    }, []);

    const toggleWishlist = useCallback((product) => {
        if (!product || product.id === undefined || product.id === null) {
            return;
        }
        setWishlistItems((prevItems) =>
            isProductInWishlist(prevItems, product.id)
                ? removeWishlistItem(prevItems, product.id)
                : addWishlistItem(prevItems, product)
        );
    }, []);

    const isInWishlist = useCallback(
        (productId) => isProductInWishlist(wishlistItems, productId),
        [wishlistItems]
    );

    const clearWishlist = useCallback(() => {
        setWishlistItems([]);
    }, []);

    const wishlistCount = wishlistItems.length;

    return (
        <WishlistContext.Provider
            value={{
                wishlistItems,
                wishlistCount,
                addToWishlist,
                removeFromWishlist,
                toggleWishlist,
                isInWishlist,
                clearWishlist
            }}
        >
            {children}
        </WishlistContext.Provider>
    );
};

export default WishlistProvider;
