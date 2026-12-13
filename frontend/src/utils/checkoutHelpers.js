import { createOrder } from './orderApi.js';
import { fetchProductById } from './productApi.js';
import { getNormalizedStock } from './productStock.js';

/**
 * Aggregates cart line-item quantities by productId across all selected sizes.
 */
export const aggregateCheckoutQuantities = (cartItems) => {
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
        return [];
    }

    const byProductId = new Map();
    for (const item of cartItems) {
        const rawId = item?.id ?? item?.productId;
        if (rawId === undefined || rawId === null || String(rawId).trim() === '') {
            continue;
        }

        const key = String(rawId).trim();
        const rawQty = Number(item?.quantity);
        const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1;

        const existing = byProductId.get(key);
        if (existing) {
            existing.requestedQuantity += qty;
        } else {
            byProductId.set(key, {
                productId: rawId,
                name: item?.name || `Product #${key}`,
                requestedQuantity: qty
            });
        }
    }

    return Array.from(byProductId.values());
};

/**
 * Normalizes a backend 409 stockError object or pre-check conflict list
 * into a structured display payload for Checkout.
 */
export const formatStockConflictDetails = (stockErrorOrConflicts, fallbackMessage = '') => {
    const rawList = Array.isArray(stockErrorOrConflicts)
        ? stockErrorOrConflicts
        : stockErrorOrConflicts && typeof stockErrorOrConflicts === 'object'
          ? [stockErrorOrConflicts]
          : [];

    const items = rawList
        .filter(Boolean)
        .map((entry) => {
            const name = entry.name || `Product #${entry.productId ?? ''}`;
            const requestedQuantity = Number(entry.requestedQuantity) || 0;
            const availableQuantity = Math.max(0, Number(entry.availableQuantity) || 0);
            const isUnavailable = entry.reason === 'PRODUCT_UNAVAILABLE';

            return {
                productId: entry.productId,
                name,
                requestedQuantity,
                availableQuantity,
                reason: entry.reason || (availableQuantity === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK'),
                detailText: isUnavailable
                    ? `${name} is currently unavailable.`
                    : availableQuantity === 0
                      ? `${name} — Requested: ${requestedQuantity}, Available: 0 (Out of Stock)`
                      : `${name} — Requested: ${requestedQuantity}, Available: ${availableQuantity}`
            };
        });

    const summary =
        fallbackMessage ||
        items[0]?.detailText ||
        'Some items in your bag are no longer available in the requested quantity.';

    return {
        title: 'Stock Availability Issue',
        summary,
        items
    };
};

/**
 * Fetches live product data for all unique cart product IDs and validates
 * active status and aggregated quantities against live MongoDB stock.
 */
export const validateCheckoutLiveStock = async (
    cartItems,
    { fetchProductByIdImpl = fetchProductById, signal } = {}
) => {
    const targets = aggregateCheckoutQuantities(cartItems);
    if (targets.length === 0) {
        return {
            valid: false,
            conflicts: [],
            liveStockById: {},
            message: 'Your cart is empty! Add items before placing an order.'
        };
    }

    const results = await Promise.allSettled(
        targets.map((target) => fetchProductByIdImpl(target.productId, { signal }))
    );

    const conflicts = [];
    const liveStockById = {};

    for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        const result = results[i];

        if (result.status === 'rejected') {
            const reason = result.reason;
            if (reason?.name === 'AbortError') {
                throw reason;
            }

            if (reason?.status === 404 || reason?.status === 400) {
                liveStockById[String(target.productId)] = 0;
                conflicts.push({
                    productId: target.productId,
                    name: target.name,
                    requestedQuantity: target.requestedQuantity,
                    availableQuantity: 0,
                    reason: 'PRODUCT_UNAVAILABLE'
                });
                continue;
            }

            return {
                valid: false,
                networkError: true,
                conflicts: [],
                liveStockById,
                message:
                    reason?.message ||
                    'Unable to verify live product stock right now. Please try again.'
            };
        }

        const liveProduct = result.value?.product;
        if (!liveProduct || liveProduct.isActive === false) {
            liveStockById[String(target.productId)] = 0;
            conflicts.push({
                productId: target.productId,
                name: liveProduct?.name || target.name,
                requestedQuantity: target.requestedQuantity,
                availableQuantity: 0,
                reason: 'PRODUCT_UNAVAILABLE'
            });
            continue;
        }

        const availableStock = getNormalizedStock(liveProduct);
        if (availableStock !== null) {
            liveStockById[String(target.productId)] = availableStock;
            if (target.requestedQuantity > availableStock) {
                conflicts.push({
                    productId: target.productId,
                    name: liveProduct.name || target.name,
                    requestedQuantity: target.requestedQuantity,
                    availableQuantity: availableStock,
                    reason: availableStock === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK'
                });
            }
        }
    }

    if (conflicts.length > 0) {
        const first = conflicts[0];
        const message =
            first.reason === 'PRODUCT_UNAVAILABLE'
                ? `"${first.name}" is currently unavailable.`
                : first.availableQuantity === 0
                  ? `"${first.name}" is currently out of stock.`
                  : `Insufficient stock for "${first.name}". Requested ${first.requestedQuantity}, only ${first.availableQuantity} available.`;

        return {
            valid: false,
            conflicts,
            liveStockById,
            message
        };
    }

    return {
        valid: true,
        conflicts: [],
        liveStockById,
        message: ''
    };
};

/**
 * Orchestrates Checkout pre-validation, order creation, 409 conflict parsing,
 * and cart clearing (strictly only on confirmed 201 order creation).
 */
export const submitCheckoutOrder = async ({
    cartItems,
    token,
    orderPayload,
    fetchProductByIdImpl = fetchProductById,
    createOrderImpl = createOrder,
    syncCartStock,
    clearCart,
    signal
}) => {
    const stockCheck = await validateCheckoutLiveStock(cartItems, {
        fetchProductByIdImpl,
        signal
    });

    if (syncCartStock && Object.keys(stockCheck.liveStockById || {}).length > 0) {
        syncCartStock(stockCheck.liveStockById);
    }

    if (!stockCheck.valid) {
        return {
            ok: false,
            stage: 'precheck',
            message: stockCheck.message,
            conflictDetails:
                stockCheck.conflicts.length > 0
                    ? formatStockConflictDetails(stockCheck.conflicts, stockCheck.message)
                    : null
        };
    }

    try {
        const data = await createOrderImpl(token, orderPayload);
        if (!data?.order) {
            return {
                ok: false,
                stage: 'submit',
                message: 'Invalid order response from server.',
                conflictDetails: null
            };
        }

        if (typeof clearCart === 'function') {
            clearCart();
        }

        return {
            ok: true,
            order: data.order
        };
    } catch (err) {
        if (err?.status === 401) {
            return {
                ok: false,
                unauthorized: true
            };
        }

        if (err?.status === 409) {
            if (
                syncCartStock &&
                err?.stockError?.productId !== undefined &&
                typeof err?.stockError?.availableQuantity === 'number'
            ) {
                syncCartStock({
                    [String(err.stockError.productId)]: err.stockError.availableQuantity
                });
            }

            const conflictDetails = formatStockConflictDetails(err.stockError, err.message);
            return {
                ok: false,
                stage: 'conflict',
                status: 409,
                message: err.message || conflictDetails.summary,
                conflictDetails
            };
        }

        return {
            ok: false,
            stage: 'submit',
            status: err?.status,
            message: err?.message || 'Unable to place order. Please try again.',
            conflictDetails: null
        };
    }
};
