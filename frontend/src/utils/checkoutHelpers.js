import { createOrder } from './orderApi.js';
import {
    createRazorpayPaymentOrder,
    loadRazorpayCheckoutScript,
    verifyRazorpayPayment
} from './paymentApi.js';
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

const defaultOpenRazorpayModal = (options) =>
    new Promise((resolve) => {
        if (typeof window === 'undefined' || typeof window.Razorpay !== 'function') {
            resolve({
                status: 'error',
                message:
                    'Razorpay Checkout failed to initialize. Please use Cash on Delivery (COD).'
            });
            return;
        }

        let settled = false;
        const finish = (outcome) => {
            if (settled) return;
            settled = true;
            resolve(outcome);
        };

        try {
            const instance = new window.Razorpay({
                ...options,
                handler: (response) => {
                    finish({ status: 'authorized', response });
                },
                modal: {
                    ondismiss: () => {
                        finish({
                            status: 'cancelled',
                            message:
                                'Payment was cancelled. Your cart is still intact — you can retry or switch to Cash on Delivery.'
                        });
                    }
                }
            });

            if (typeof instance.on === 'function') {
                instance.on('payment.failed', (failure) => {
                    finish({
                        status: 'failed',
                        message:
                            failure?.error?.description ||
                            'Online payment failed. Please try again or choose Cash on Delivery (COD).'
                    });
                });
            }

            instance.open();
        } catch (err) {
            finish({
                status: 'error',
                message:
                    err?.message ||
                    'Razorpay Checkout failed to initialize. Please use Cash on Delivery (COD).'
            });
        }
    });

/**
 * Orchestrates Razorpay Test Mode checkout:
 * 1. Live stock pre-check
 * 2. Server-calculated Razorpay order creation (when backend Key ID & Key Secret are configured)
 *    OR frontend-only Test Mode popup fallback when backend returns PAYMENT_GATEWAY_NOT_CONFIGURED
 *    and a valid `rzp_test_...` public Key ID is configured
 * 3. Checkout.js modal execution
 * 4. Backend HMAC-SHA256 verification & order creation (cart cleared ONLY on verified backend success)
 */
export const submitRazorpayCheckout = async ({
    cartItems,
    token,
    orderPayload,
    user,
    publicKeyId: explicitPublicKeyId,
    fetchProductByIdImpl = fetchProductById,
    createPaymentOrderImpl = createRazorpayPaymentOrder,
    verifyPaymentImpl = verifyRazorpayPayment,
    loadRazorpayScriptImpl = loadRazorpayCheckoutScript,
    openRazorpayModalImpl = defaultOpenRazorpayModal,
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

    const configuredTestKeyId =
        (typeof explicitPublicKeyId === 'string' && explicitPublicKeyId.trim()) ||
        (import.meta.env?.VITE_RAZORPAY_KEY_ID?.trim() || '');

    let gatewayOrder;
    let isUnverifiedFrontendDemo = false;

    try {
        gatewayOrder = await createPaymentOrderImpl(token, orderPayload, { signal });
    } catch (err) {
        if (err?.status === 401) {
            return { ok: false, unauthorized: true };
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

        const canUseTestPopupFallback =
            err?.status === 503 &&
            err?.code === 'PAYMENT_GATEWAY_NOT_CONFIGURED' &&
            configuredTestKeyId.startsWith('rzp_test_');

        if (!canUseTestPopupFallback) {
            return {
                ok: false,
                stage: 'create-order',
                status: err?.status,
                code: err?.code,
                message:
                    configuredTestKeyId.startsWith('rzp_live_')
                        ? 'Live Razorpay keys are not permitted. Configure a Razorpay Test Mode Key ID (rzp_test_...) only.'
                        : err?.message ||
                          'Unable to initiate online payment. You can still place your order using Cash on Delivery (COD).',
                conflictDetails: null
            };
        }

        const fallbackTotalInr = Array.isArray(cartItems)
            ? cartItems.reduce((sum, item) => {
                  const unitPrice = Number(item?.price) || 0;
                  const qty = Number.isFinite(Number(item?.quantity)) && Number(item?.quantity) >= 1
                      ? Math.floor(Number(item.quantity))
                      : 1;
                  return sum + unitPrice * qty;
              }, 0)
            : 0;
        const fallbackAmountPaise = Math.round(fallbackTotalInr * 100);

        if (!Number.isInteger(fallbackAmountPaise) || fallbackAmountPaise < 100) {
            return {
                ok: false,
                stage: 'create-order',
                message: 'Order total must be at least ₹1 for Razorpay Test Checkout.',
                conflictDetails: null
            };
        }

        isUnverifiedFrontendDemo = true;
        gatewayOrder = {
            keyId: configuredTestKeyId,
            amount: fallbackAmountPaise,
            currency: 'INR',
            razorpayOrderId: null
        };
    }

    const publicKeyId =
        (typeof gatewayOrder?.keyId === 'string' && gatewayOrder.keyId.trim()) ||
        configuredTestKeyId;

    if (publicKeyId.startsWith('rzp_live_')) {
        return {
            ok: false,
            stage: 'create-order',
            message:
                'Live Razorpay keys are not permitted. Configure a Razorpay Test Mode Key ID (rzp_test_...) only.',
            conflictDetails: null
        };
    }

    if (
        !publicKeyId ||
        !gatewayOrder?.amount ||
        (!isUnverifiedFrontendDemo && !gatewayOrder?.razorpayOrderId)
    ) {
        return {
            ok: false,
            stage: 'create-order',
            message: 'Invalid payment initialization response from server.',
            conflictDetails: null
        };
    }

    try {
        await loadRazorpayScriptImpl();
    } catch (err) {
        return {
            ok: false,
            stage: 'script',
            message:
                err?.message ||
                'Unable to load Razorpay payment gateway. Please use Cash on Delivery (COD).',
            conflictDetails: null
        };
    }

    const modalOptions = {
        key: publicKeyId,
        amount: gatewayOrder.amount,
        currency: gatewayOrder.currency || 'INR',
        name: 'H&B Fashion',
        description: isUnverifiedFrontendDemo
            ? 'Test Mode Checkout Preview (Unverified — No Server Order)'
            : 'Order Payment (Test Mode)',
        ...(gatewayOrder.razorpayOrderId ? { order_id: gatewayOrder.razorpayOrderId } : {}),
        prefill: {
            name: orderPayload?.shippingAddress?.fullName || user?.name || '',
            email: orderPayload?.shippingAddress?.email || user?.email || '',
            contact: orderPayload?.shippingAddress?.phone || user?.phone || ''
        },
        theme: {
            color: '#222222'
        }
    };

    const modalResult = await openRazorpayModalImpl(modalOptions);

    if (modalResult?.status !== 'authorized' || !modalResult?.response) {
        return {
            ok: false,
            cancelled: modalResult?.status === 'cancelled',
            stage: 'payment',
            message:
                modalResult?.message ||
                'Payment was not completed. Your cart items are still saved.',
            conflictDetails: null
        };
    }

    if (isUnverifiedFrontendDemo) {
        const paymentId =
            typeof modalResult.response?.razorpay_payment_id === 'string'
                ? modalResult.response.razorpay_payment_id.trim()
                : '';

        return {
            ok: false,
            unverifiedDemo: true,
            stage: 'unverified-callback',
            paymentId: paymentId || null,
            message: paymentId
                ? `Razorpay Test Checkout callback returned Payment ID ${paymentId}, but this transaction is UNVERIFIED and NOT captured because the backend Razorpay Key Secret is not configured. No paid order was created and your cart was kept intact. Use Cash on Delivery (COD) to place a real order.`
                : 'Razorpay Test Checkout callback executed, but this transaction is UNVERIFIED and NOT captured because the backend Razorpay Key Secret is not configured. No paid order was created and your cart was kept intact. Use Cash on Delivery (COD) to place a real order.',
            conflictDetails: null
        };
    }

    try {
        const verified = await verifyPaymentImpl(
            token,
            {
                razorpay_order_id: modalResult.response.razorpay_order_id,
                razorpay_payment_id: modalResult.response.razorpay_payment_id,
                razorpay_signature: modalResult.response.razorpay_signature
            },
            { signal }
        );

        if (!verified?.order) {
            return {
                ok: false,
                stage: 'verify',
                message: 'Payment verification returned an invalid order response.',
                conflictDetails: null
            };
        }

        if (typeof clearCart === 'function') {
            clearCart();
        }

        return {
            ok: true,
            order: verified.order
        };
    } catch (err) {
        if (err?.status === 401) {
            return { ok: false, unauthorized: true };
        }
        if (err?.status === 409) {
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
            stage: 'verify',
            status: err?.status,
            message:
                err?.message ||
                'Payment verification failed. Your cart was not cleared — please contact support if debited.',
            conflictDetails: null
        };
    }
};
