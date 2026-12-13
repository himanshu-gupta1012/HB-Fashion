import { getNormalizedStock } from './productStock.js';

export const CART_STORAGE_KEY = 'hb_fashion_cart';
export const GUEST_CART_STORAGE_KEY = 'hb_fashion_cart::guest';

const normalizeSize = (selectedSize) =>
    typeof selectedSize === 'string' ? selectedSize.trim() : '';

/**
 * Resolves the storage key scoped to the currently authenticated user,
 * or the isolated guest cart key when logged out.
 */
export const getCartStorageKey = (user) => {
    if (!user || typeof user !== 'object') {
        return GUEST_CART_STORAGE_KEY;
    }

    const rawId = user.id ?? user._id;
    const normalizedId =
        rawId !== undefined && rawId !== null ? String(rawId).trim() : '';
    if (normalizedId) {
        return `${CART_STORAGE_KEY}::user::${normalizedId}`;
    }

    const normalizedEmail =
        typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
    if (normalizedEmail) {
        return `${CART_STORAGE_KEY}::user::${normalizedEmail}`;
    }

    return GUEST_CART_STORAGE_KEY;
};

/**
 * Builds a stable composite key from product ID and selected size.
 */
export const getCartItemKey = (productId, selectedSize = '') => {
    const idPart = productId !== undefined && productId !== null ? String(productId).trim() : '';
    const sizePart = normalizeSize(selectedSize);
    return `${idPart}::${sizePart}`;
};

/**
 * Sums total quantity in cart across all size variants for a given product ID.
 */
export const getProductQuantityInCart = (cartItems, productId) => {
    if (!Array.isArray(cartItems) || productId === undefined || productId === null) {
        return 0;
    }

    const targetId = String(productId).trim();
    return cartItems.reduce((sum, item) => {
        if (String(item?.id ?? '').trim() !== targetId) {
            return sum;
        }
        const qty = Number(item?.quantity);
        return sum + (Number.isFinite(qty) && qty >= 1 ? Math.floor(qty) : 0);
    }, 0);
};

/**
 * Resolves the effective numeric stock for a product across incoming payload,
 * live stock lookup map, or existing cart entries. Returns null if uncapped.
 */
export const resolveEffectiveProductStock = (cartItems, productId, explicitStock, liveStockById) => {
    const directStock = getNormalizedStock(explicitStock);
    if (directStock !== null) {
        return directStock;
    }

    if (liveStockById) {
        const mapped =
            liveStockById instanceof Map
                ? liveStockById.get(productId) ?? liveStockById.get(String(productId))
                : liveStockById[productId] ?? liveStockById[String(productId)];
        const mappedStock = getNormalizedStock(mapped);
        if (mappedStock !== null) {
            return mappedStock;
        }
    }

    if (Array.isArray(cartItems)) {
        const targetId = String(productId).trim();
        for (const item of cartItems) {
            if (String(item?.id ?? '').trim() === targetId) {
                const itemStock = getNormalizedStock(item);
                if (itemStock !== null) {
                    return itemStock;
                }
            }
        }
    }

    return null;
};

/**
 * Validates and normalizes a stored or incoming cart item object.
 * Returns null when required fields are missing or invalid.
 */
export const normalizeCartItem = (rawItem) => {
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

    const rawQuantity = Number(rawItem.quantity);
    const quantity =
        Number.isFinite(rawQuantity) && rawQuantity >= 1 ? Math.floor(rawQuantity) : 1;

    const selectedSize = normalizeSize(rawItem.selectedSize);
    const normalizedStock = getNormalizedStock(rawItem);
    const normalized = {
        ...rawItem,
        price,
        quantity
    };

    if (normalizedStock !== null) {
        normalized.stock = normalizedStock;
    } else {
        delete normalized.stock;
    }

    if (selectedSize) {
        normalized.selectedSize = selectedSize;
    } else {
        delete normalized.selectedSize;
    }

    return normalized;
};

const clearStoredCart = (storage, storageKey = CART_STORAGE_KEY) => {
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
 * Reads and sanitizes persisted cart items from localStorage.
 * Safely falls back to [] on missing, corrupted, or invalid data.
 */
export const readStoredCart = (storage = getDefaultStorage(), storageKey = CART_STORAGE_KEY) => {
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
            clearStoredCart(storage, storageKey);
            return [];
        }

        const deduped = new Map();
        for (const entry of parsed) {
            const item = normalizeCartItem(entry);
            if (!item) continue;

            const key = getCartItemKey(item.id, item.selectedSize);
            const existing = deduped.get(key);
            if (existing) {
                deduped.set(key, {
                    ...existing,
                    quantity: existing.quantity + item.quantity
                });
            } else {
                deduped.set(key, item);
            }
        }

        return Array.from(deduped.values());
    } catch {
        clearStoredCart(storage, storageKey);
        return [];
    }
};

/**
 * Persists cart items to localStorage safely.
 */
export const writeStoredCart = (
    cartItems,
    storage = getDefaultStorage(),
    storageKey = CART_STORAGE_KEY
) => {
    if (!storage || typeof storage.setItem !== 'function') {
        return;
    }

    try {
        if (!Array.isArray(cartItems) || cartItems.length === 0) {
            storage.removeItem(storageKey);
            return;
        }

        storage.setItem(storageKey, JSON.stringify(cartItems));
    } catch {
        // Ignore storage errors in restricted environments (e.g., quota exceeded or private mode)
    }
};

/**
 * Adds a product (with optional selectedSize) to the cart while enforcing
 * product-level stock limits across all size variants when stock is tracked.
 * Returns { ok, reason, message, items, addedQuantity, totalProductQuantity, availableStock }.
 */
export const addCartItemWithResult = (prevItems, product, quantityToAdd = 1) => {
    const safePrev = Array.isArray(prevItems) ? prevItems : [];
    if (!product || typeof product !== 'object') {
        return {
            ok: false,
            reason: 'INVALID_PRODUCT',
            message: 'Invalid product.',
            items: safePrev,
            addedQuantity: 0,
            totalProductQuantity: 0,
            availableStock: null
        };
    }

    const rawQty = Number(quantityToAdd);
    const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1;

    const normalizedIncoming = normalizeCartItem({ ...product, quantity: qty });
    if (!normalizedIncoming) {
        return {
            ok: false,
            reason: 'INVALID_PRODUCT',
            message: 'Invalid product.',
            items: safePrev,
            addedQuantity: 0,
            totalProductQuantity: 0,
            availableStock: null
        };
    }

    const currentProductQty = getProductQuantityInCart(safePrev, normalizedIncoming.id);
    const availableStock = resolveEffectiveProductStock(
        safePrev,
        normalizedIncoming.id,
        normalizedIncoming.stock
    );

    if (availableStock !== null) {
        if (availableStock === 0) {
            return {
                ok: false,
                reason: 'OUT_OF_STOCK',
                message: `"${normalizedIncoming.name}" is currently out of stock.`,
                items: safePrev,
                addedQuantity: 0,
                totalProductQuantity: currentProductQty,
                availableStock: 0
            };
        }

        const remaining = Math.max(0, availableStock - currentProductQty);
        if (remaining === 0) {
            return {
                ok: false,
                reason: 'STOCK_LIMIT_REACHED',
                message: `Maximum available stock (${availableStock}) reached for "${normalizedIncoming.name}".`,
                items: safePrev,
                addedQuantity: 0,
                totalProductQuantity: currentProductQty,
                availableStock
            };
        }

        if (qty > remaining) {
            return {
                ok: false,
                reason: 'EXCEEDS_STOCK',
                message: `Only ${remaining} more ${remaining === 1 ? 'unit' : 'units'} of "${normalizedIncoming.name}" can be added (${availableStock} total in stock).`,
                items: safePrev,
                addedQuantity: 0,
                totalProductQuantity: currentProductQty,
                availableStock
            };
        }
    }

    const targetKey = getCartItemKey(normalizedIncoming.id, normalizedIncoming.selectedSize);
    const existingProduct = safePrev.find(
        (item) => getCartItemKey(item.id, item.selectedSize) === targetKey
    );

    const targetId = String(normalizedIncoming.id).trim();
    let nextItems;

    if (existingProduct) {
        nextItems = safePrev.map((item) => {
            if (getCartItemKey(item.id, item.selectedSize) === targetKey) {
                return {
                    ...item,
                    ...normalizedIncoming,
                    quantity: item.quantity + qty
                };
            }
            if (availableStock !== null && String(item.id).trim() === targetId) {
                return { ...item, stock: availableStock };
            }
            return item;
        });
    } else {
        const syncedPrev =
            availableStock !== null
                ? safePrev.map((item) =>
                      String(item.id).trim() === targetId
                          ? { ...item, stock: availableStock }
                          : item
                  )
                : safePrev;
        nextItems = [...syncedPrev, normalizedIncoming];
    }

    return {
        ok: true,
        reason: null,
        message: '',
        items: nextItems,
        addedQuantity: qty,
        totalProductQuantity: currentProductQty + qty,
        availableStock
    };
};

/**
 * Adds a product (with optional selectedSize) to the cart, keeping distinct
 * (productId, selectedSize) pairs as separate line items.
 */
export const addCartItem = (prevItems, product, quantityToAdd = 1) =>
    addCartItemWithResult(prevItems, product, quantityToAdd).items;

const matchesCartTarget = (item, identifier, selectedSize) => {
    if (selectedSize !== undefined) {
        return (
            getCartItemKey(item.id, item.selectedSize) ===
            getCartItemKey(identifier, selectedSize)
        );
    }

    if (typeof identifier === 'string' && identifier.includes('::')) {
        return getCartItemKey(item.id, item.selectedSize) === identifier;
    }

    return item.id === identifier;
};

/**
 * Updates quantity for a cart item identified by (id, selectedSize) or composite key,
 * enforcing product-level stock limits across all size variants when stock is tracked.
 * Returns { ok, reason, message, items, totalProductQuantity, availableStock }.
 */
export const updateCartItemQuantityWithResult = (
    prevItems,
    identifier,
    action,
    selectedSize,
    liveStockById = null
) => {
    const safePrev = Array.isArray(prevItems) ? prevItems : [];
    const hasExactMatch =
        selectedSize === undefined &&
        !(typeof identifier === 'string' && identifier.includes('::')) &&
        safePrev.some(
            (item) =>
                getCartItemKey(item.id, item.selectedSize) === getCartItemKey(identifier, '')
        );

    const targetItem = safePrev.find((item) =>
        hasExactMatch
            ? getCartItemKey(item.id, item.selectedSize) === getCartItemKey(identifier, '')
            : matchesCartTarget(item, identifier, selectedSize)
    );

    if (!targetItem) {
        return {
            ok: false,
            reason: 'ITEM_NOT_FOUND',
            message: 'Cart item not found.',
            items: safePrev,
            totalProductQuantity: 0,
            availableStock: null
        };
    }

    const availableStock = resolveEffectiveProductStock(
        safePrev,
        targetItem.id,
        undefined,
        liveStockById
    );
    const currentProductQty = getProductQuantityInCart(safePrev, targetItem.id);

    if (action === 'increase' && availableStock !== null && currentProductQty + 1 > availableStock) {
        return {
            ok: false,
            reason: availableStock === 0 ? 'OUT_OF_STOCK' : 'STOCK_LIMIT_REACHED',
            message:
                availableStock === 0
                    ? `"${targetItem.name}" is currently out of stock.`
                    : `Maximum available stock (${availableStock}) reached for "${targetItem.name}".`,
            items: safePrev,
            totalProductQuantity: currentProductQty,
            availableStock
        };
    }

    const nextItems = safePrev.map((item) => {
        const isMatch = hasExactMatch
            ? getCartItemKey(item.id, item.selectedSize) === getCartItemKey(identifier, '')
            : matchesCartTarget(item, identifier, selectedSize);

        if (!isMatch) {
            return item;
        }

        return {
            ...item,
            quantity:
                action === 'increase'
                    ? item.quantity + 1
                    : Math.max(1, item.quantity - 1)
        };
    });

    const nextTotalQty = getProductQuantityInCart(nextItems, targetItem.id);

    return {
        ok: true,
        reason: null,
        message: '',
        items: nextItems,
        totalProductQuantity: nextTotalQty,
        availableStock
    };
};

/**
 * Updates quantity for a cart item identified by (id, selectedSize) or composite key.
 */
export const updateCartItemQuantity = (prevItems, identifier, action, selectedSize, liveStockById) =>
    updateCartItemQuantityWithResult(prevItems, identifier, action, selectedSize, liveStockById)
        .items;

/**
 * Syncs live stock snapshots onto existing cart items without removing items.
 */
export const syncCartItemsStock = (prevItems, liveStockById) => {
    if (!Array.isArray(prevItems) || prevItems.length === 0 || !liveStockById) {
        return prevItems;
    }

    let changed = false;
    const nextItems = prevItems.map((item) => {
        const mapped =
            liveStockById instanceof Map
                ? liveStockById.get(item.id) ?? liveStockById.get(String(item.id))
                : liveStockById[item.id] ?? liveStockById[String(item.id)];
        const liveStock = getNormalizedStock(mapped);
        if (liveStock === null || item.stock === liveStock) {
            return item;
        }
        changed = true;
        return { ...item, stock: liveStock };
    });

    return changed ? nextItems : prevItems;
};

/**
 * Evaluates stale localStorage cart items against current stock levels,
 * returning per-product stock issues when quantities exceed available stock or stock is 0.
 */
export const getCartStockIssues = (cartItems, liveStockById = null) => {
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
        return [];
    }

    const grouped = new Map();
    for (const item of cartItems) {
        const key = String(item?.id ?? '').trim();
        if (!key) continue;

        const qty = Number(item?.quantity) || 0;
        const availableStock = resolveEffectiveProductStock(
            cartItems,
            item.id,
            undefined,
            liveStockById
        );

        const existing = grouped.get(key);
        if (existing) {
            existing.totalQuantity += qty;
        } else {
            grouped.set(key, {
                productId: item.id,
                name: item.name,
                totalQuantity: qty,
                availableStock
            });
        }
    }

    const issues = [];
    for (const entry of grouped.values()) {
        if (entry.availableStock === null) continue;
        if (entry.availableStock === 0 || entry.totalQuantity > entry.availableStock) {
            issues.push({
                ...entry,
                reason: entry.availableStock === 0 ? 'OUT_OF_STOCK' : 'EXCEEDS_STOCK'
            });
        }
    }

    return issues;
};

/**
 * Removes a cart item identified by (id, selectedSize) or composite key.
 */
export const removeCartItem = (prevItems, identifier, selectedSize) => {
    const hasExactMatch =
        selectedSize === undefined &&
        !(typeof identifier === 'string' && identifier.includes('::')) &&
        prevItems.some(
            (item) =>
                getCartItemKey(item.id, item.selectedSize) === getCartItemKey(identifier, '')
        );

    return prevItems.filter((item) => {
        const isMatch = hasExactMatch
            ? getCartItemKey(item.id, item.selectedSize) === getCartItemKey(identifier, '')
            : matchesCartTarget(item, identifier, selectedSize);
        return !isMatch;
    });
};

/**
 * Loads the cart for the given storage key. If transitioning from an active
 * guest cart into an authenticated user key, merges guest items cleanly
 * (respecting stock bounds) and clears the guest cart key so items never leak
 * across different accounts.
 */
export const loadCartForStorageKey = (storageKey, storage = getDefaultStorage()) => {
    let items = readStoredCart(storage, storageKey);

    if (storageKey && storageKey !== GUEST_CART_STORAGE_KEY) {
        const guestItems = readStoredCart(storage, GUEST_CART_STORAGE_KEY);
        if (guestItems.length > 0) {
            for (const guestItem of guestItems) {
                const directResult = addCartItemWithResult(items, guestItem, guestItem.quantity);
                if (directResult.ok) {
                    items = directResult.items;
                    continue;
                }

                if (
                    directResult.reason === 'EXCEEDS_STOCK' &&
                    typeof directResult.availableStock === 'number'
                ) {
                    const currentQty = getProductQuantityInCart(items, guestItem.id);
                    const remaining = Math.max(0, directResult.availableStock - currentQty);
                    if (remaining > 0) {
                        const cappedResult = addCartItemWithResult(items, guestItem, remaining);
                        if (cappedResult.ok) {
                            items = cappedResult.items;
                        }
                    }
                }
            }

            writeStoredCart([], storage, GUEST_CART_STORAGE_KEY);
            writeStoredCart(items, storage, storageKey);
        }
    }

    return items;
};
