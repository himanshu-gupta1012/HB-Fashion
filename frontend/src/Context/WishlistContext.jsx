import { useCallback, useEffect, useState } from 'react';
import { WishlistContext } from './useWishlist';
import { useAuth } from './useAuth';
import {
    addWishlistItem,
    getWishlistStorageKey,
    isProductInWishlist,
    loadWishlistForStorageKey,
    removeWishlistItem,
    writeStoredWishlist
} from '../utils/wishlistHelpers';

const WishlistSessionProvider = ({ storageKey, children }) => {
    const [wishlistItems, setWishlistItems] = useState(() =>
        loadWishlistForStorageKey(storageKey)
    );

    useEffect(() => {
        writeStoredWishlist(wishlistItems, undefined, storageKey);
    }, [wishlistItems, storageKey]);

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

const WishlistProvider = ({ children }) => {
    const { user, isAuthenticated } = useAuth();
    const activeStorageKey = getWishlistStorageKey(isAuthenticated ? user : null);

    return (
        <WishlistSessionProvider key={activeStorageKey} storageKey={activeStorageKey}>
            {children}
        </WishlistSessionProvider>
    );
};

export default WishlistProvider;
