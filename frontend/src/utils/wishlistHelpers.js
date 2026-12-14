import { addCartItemWithResult } from './cartHelpers.js';

export const WISHLIST_STORAGE_KEY = 'hb_fashion_wishlist';
export const GUEST_WISHLIST_STORAGE_KEY = 'hb_fashion_wishlist::guest';

const normalizeSize = (selectedSize) =>
    typeof selectedSize === 'string' ? selectedSize.trim() : '';

/**
 * Resolves the storage key scoped to the currently authenticated user,
 * or the isolated guest wishlist key when logged out.
 */
export const getWishlistStorageKey = (user) => {
    if (!user || typeof user !== 'object') {
        return GUEST_WISHLIST_STORAGE_KEY;
    }

    const rawId = user.id ?? user._id;
    const normalizedId =
        rawId !== undefined && rawId !== null ? String(rawId).trim() : '';
    if (normalizedId) {
        return `${WISHLIST_STORAGE_KEY}::user::${normalizedId}`;
    }

    const normalizedEmail =
        typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (normalizedEmail) {
        return `${WISHLIST_STORAGE_KEY}::user::${normalizedEmail}`;
    }

    return GUEST_WISHLIST_STORAGE_KEY;
};

/**
 * Validates and normalizes a wishlist product object.
 * Returns null when required fields are missing or invalid.
 */
export const normalizeWishlistItem = (rawItem) => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        return null;
    }

    const rawId = rawItem.id;
    if (
        rawId === undefined ||
        rawId === null ||
        (typeof rawId === 'string' && !rawId.trim()) ||
        (typeof rawId === 'number' && !Number.isFinite(rawId))
    ) {
        return null;
    }

    if (typeof rawItem.name !== 'string' || !rawItem.name.trim()) {
        return null;
    }

    const price = Number(rawItem.price);
    if (!Number.isFinite(price) || price < 0) {
        return null;
    }

    const selectedSize = normalizeSize(rawItem.selectedSize);
    const normalized = {
        ...rawItem,
        price
    };

    if (selectedSize) {
        normalized.selectedSize = selectedSize;
    } else {
        delete normalized.selectedSize;
    }

    return normalized;
};

const clearStoredWishlist = (storage, storageKey = WISHLIST_STORAGE_KEY) => {
    try {
        storage?.removeItem(storageKey);
    } catch {
        // Ignore storage errors in restricted environments
    }
};

const getDefaultStorage = () => {
    try {
        return typeof globalThis !== 'undefined' && globalThis.localStorage
            ? globalThis.localStorage
            : null;
    } catch {
        return null;
    }
};

/**
 * Reads and sanitizes persisted wishlist items from localStorage.
 * Safely deduplicates by product ID and falls back to [] on invalid data.
 */
export const readStoredWishlist = (
    storage = getDefaultStorage(),
    storageKey = WISHLIST_STORAGE_KEY
) => {
    if (!storage || typeof storage.getItem !== 'function') {
        return [];
    }

    try {
        const raw = storage.getItem(storageKey);
        if (!raw || typeof raw !== 'string') {
            return [];
        }

        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
            clearStoredWishlist(storage, storageKey);
            return [];
        }

        const deduped = new Map();
        for (const entry of parsed) {
            const item = normalizeWishlistItem(entry);
            if (!item) continue;

            const key = String(item.id);
            if (!deduped.has(key)) {
                deduped.set(key, item);
            }
        }

        return Array.from(deduped.values());
    } catch {
        clearStoredWishlist(storage, storageKey);
        return [];
    }
};

/**
 * Persists wishlist items to localStorage safely.
 */
export const writeStoredWishlist = (
    items,
    storage = getDefaultStorage(),
    storageKey = WISHLIST_STORAGE_KEY
) => {
    if (!storage || typeof storage.setItem !== 'function') {
        return;
    }

    try {
        if (!Array.isArray(items) || items.length === 0) {
            storage.removeItem(storageKey);
            return;
        }

        storage.setItem(storageKey, JSON.stringify(items));
    } catch {
        // Ignore storage errors in restricted environments
    }
};

/**
 * Loads the wishlist strictly for the given user or guest storage key,
 * keeping guest and user wishlists isolated across login/logout transitions.
 */
export const loadWishlistForStorageKey = (storageKey, storage = getDefaultStorage()) => {
    const resolvedKey =
        typeof storageKey === 'string' && storageKey.trim()
            ? storageKey
            : GUEST_WISHLIST_STORAGE_KEY;
    return readStoredWishlist(storage, resolvedKey);
};

/**
 * Checks whether a product ID is already present in the wishlist.
 */
export const isProductInWishlist = (items, productId) => {
    if (!Array.isArray(items) || productId === undefined || productId === null) {
        return false;
    }
    const targetId = String(productId);
    return items.some((item) => String(item?.id) === targetId);
};

/**
 * Adds a product to the wishlist while preventing duplicates by product ID.
 * If already present and a new selectedSize is provided, updates that size without duplicating.
 */
export const addWishlistItem = (prevItems, product) => {
    const normalized = normalizeWishlistItem(product);
    if (!normalized) {
        return prevItems;
    }

    const targetId = String(normalized.id);
    const existingIndex = prevItems.findIndex((item) => String(item.id) === targetId);

    if (existingIndex !== -1) {
        if (normalized.selectedSize && prevItems[existingIndex].selectedSize !== normalized.selectedSize) {
            return prevItems.map((item, idx) =>
                idx === existingIndex
                    ? { ...item, selectedSize: normalized.selectedSize }
                    : item
            );
        }
        return prevItems;
    }

    return [...prevItems, normalized];
};

/**
 * Removes a product from the wishlist by product ID.
 */
export const removeWishlistItem = (prevItems, productId) => {
    if (!Array.isArray(prevItems) || productId === undefined || productId === null) {
        return prevItems;
    }
    const targetId = String(productId);
    return prevItems.filter((item) => String(item?.id) !== targetId);
};

/**
 * Moves a wishlist item into the cart only if stock validation succeeds.
 * Preserves the wishlist item untouched when stock is 0 or exceeds available stock.
 */
export const moveWishlistItemToCart = ({
    wishlistItems,
    cartItems,
    item,
    selectedSize = '',
    liveStock
}) => {
    const productToAdd = {
        ...item,
        ...(selectedSize ? { selectedSize } : {}),
        ...(liveStock !== undefined && liveStock !== null ? { stock: liveStock } : {})
    };

    const cartResult = addCartItemWithResult(cartItems, productToAdd, 1);
    if (!cartResult.ok) {
        return {
            ok: false,
            reason: cartResult.reason,
            message: cartResult.message,
            cartItems,
            wishlistItems
        };
    }

    return {
        ok: true,
        reason: null,
        message: '',
        cartItems: cartResult.items,
        wishlistItems: removeWishlistItem(wishlistItems, item?.id)
    };
};
