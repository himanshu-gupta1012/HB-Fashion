import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import {
    validateAddressPhone,
    validateCanonicalIndianLocation,
    validateIndianPincodeValue
} from '../utils/addressValidation.js';
import { verifyIndianPincode } from '../services/pincodeService.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ITEM_QUANTITY = 50;
export const STANDARD_COD_SHIPPING_CHARGE = 0;

export const generateOrderNumber = () => {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `HB-${datePart}-${randomPart}`;
};

export const formatOrderResponse = (order) => ({
    id: order._id,
    orderNumber: order.orderNumber,
    items: order.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        category: item.category,
        image: item.image,
        selectedSize: item.selectedSize,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        lineTotal: item.lineTotal
    })),
    shippingAddress: {
        fullName: order.shippingAddress.fullName,
        email: order.shippingAddress.email,
        phone: order.shippingAddress.phone,
        address: order.shippingAddress.address,
        city: order.shippingAddress.city,
        state: order.shippingAddress.state,
        pincode: order.shippingAddress.pincode
    },
    subtotal: order.subtotal,
    shippingCharge: order.shippingCharge,
    totalAmount: order.totalAmount,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    gatewayOrderId: order.gatewayOrderId || null,
    gatewayPaymentId: order.gatewayPaymentId || null,
    paidAt: order.paidAt || null,
    orderStatus: order.orderStatus,
    createdAt: order.createdAt
});

export const validateShippingAddress = (rawAddress) => {
    if (!rawAddress || typeof rawAddress !== 'object' || Array.isArray(rawAddress)) {
        return { error: 'Shipping address is required' };
    }

    const fullName =
        typeof rawAddress.fullName === 'string'
            ? rawAddress.fullName.trim()
            : typeof rawAddress.name === 'string'
              ? rawAddress.name.trim()
              : '';
    if (fullName.length < 2 || fullName.length > 80) {
        return { error: 'Full name must be between 2 and 80 characters' };
    }

    const email = typeof rawAddress.email === 'string' ? rawAddress.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(email)) {
        return { error: 'Please provide a valid email address' };
    }

    const phoneResult = validateAddressPhone(rawAddress.phone);
    if (phoneResult.error) {
        return { error: phoneResult.error };
    }
    const phone = phoneResult.value;

    const address = typeof rawAddress.address === 'string' ? rawAddress.address.trim() : '';
    if (address.length < 5 || address.length > 300) {
        return { error: 'Address must be between 5 and 300 characters' };
    }

    const locationResult = validateCanonicalIndianLocation(rawAddress.state, rawAddress.city);
    if (locationResult.error) {
        return { error: locationResult.error };
    }
    const { state: canonicalState, city: canonicalCity } = locationResult;

    const pincodeResult = validateIndianPincodeValue(rawAddress.pincode);
    if (pincodeResult.error) {
        return { error: pincodeResult.error };
    }
    const pincode = pincodeResult.value;

    return {
        value: {
            fullName,
            email,
            phone,
            address,
            city: canonicalCity,
            state: canonicalState,
            pincode
        }
    };
};

export const buildValidatedOrderItems = async (rawItems) => {
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
        return { error: 'Your cart is empty. Add at least one item before placing an order.' };
    }

    const parsedItems = [];
    const requestedProductIds = new Set();

    for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
            return { error: 'Invalid order item format' };
        }

        const rawProductId = rawItem.productId ?? rawItem.id;
        const numericId = Number(rawProductId);
        if (
            rawProductId === undefined ||
            rawProductId === null ||
            rawProductId === '' ||
            typeof rawProductId === 'boolean' ||
            !Number.isInteger(numericId) ||
            numericId <= 0
        ) {
            return { error: `Invalid or unknown product in order (ID: ${String(rawProductId ?? '')})` };
        }

        requestedProductIds.add(numericId);
        parsedItems.push({ rawItem, productId: numericId });
    }

    const productDocs = await Product.find({
        productId: { $in: [...requestedProductIds] }
    }).select('productId name category price image isActive stock');

    const productById = new Map(productDocs.map((doc) => [doc.productId, doc]));
    const validatedItems = [];
    const aggregatedQuantities = new Map();

    for (const { rawItem, productId } of parsedItems) {
        const catalogProduct = productById.get(productId);
        if (!catalogProduct) {
            return { error: `Invalid or unknown product in order (ID: ${productId})` };
        }

        const quantity = Number(rawItem.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
            return {
                error: `Invalid quantity for "${catalogProduct.name}". Quantity must be a whole number between 1 and ${MAX_ITEM_QUANTITY}.`
            };
        }

        let selectedSize = '';
        if (rawItem.selectedSize !== undefined && rawItem.selectedSize !== null) {
            if (typeof rawItem.selectedSize !== 'string' || rawItem.selectedSize.trim().length > 20) {
                return { error: `Invalid size selected for "${catalogProduct.name}"` };
            }
            selectedSize = rawItem.selectedSize.trim();
        }

        const unitPrice = catalogProduct.price;
        const lineTotal = unitPrice * quantity;

        validatedItems.push({
            productId: catalogProduct.productId,
            name: catalogProduct.name,
            category: catalogProduct.category,
            image: catalogProduct.image,
            selectedSize,
            unitPrice,
            quantity,
            lineTotal
        });

        const existingAggregate = aggregatedQuantities.get(catalogProduct.productId);
        if (existingAggregate) {
            existingAggregate.requestedQuantity += quantity;
        } else {
            aggregatedQuantities.set(catalogProduct.productId, {
                productId: catalogProduct.productId,
                name: catalogProduct.name,
                requestedQuantity: quantity
            });
        }
    }

    return {
        value: validatedItems,
        aggregatedTargets: [...aggregatedQuantities.values()].sort(
            (a, b) => a.productId - b.productId
        )
    };
};

export const buildStockConflictPayload = ({ productId, name, requestedQuantity, availableQuantity, isActive }) => {
    if (!isActive) {
        return {
            success: false,
            code: 'PRODUCT_UNAVAILABLE',
            message: `"${name}" is currently unavailable.`,
            stockError: {
                productId,
                name,
                requestedQuantity,
                availableQuantity: 0,
                reason: 'PRODUCT_UNAVAILABLE'
            }
        };
    }

    const safeAvailable = Math.max(0, Number.isFinite(availableQuantity) ? availableQuantity : 0);
    return {
        success: false,
        code: 'INSUFFICIENT_STOCK',
        message:
            safeAvailable === 0
                ? `"${name}" is currently out of stock.`
                : `Insufficient stock for "${name}". Requested ${requestedQuantity}, only ${safeAvailable} available.`,
        stockError: {
            productId,
            name,
            requestedQuantity,
            availableQuantity: safeAvailable,
            reason: safeAvailable === 0 ? 'OUT_OF_STOCK' : 'INSUFFICIENT_STOCK'
        }
    };
};

export const rollbackStockDeductions = async (deductions) => {
    if (!Array.isArray(deductions) || deductions.length === 0) return;

    for (let i = deductions.length - 1; i >= 0; i -= 1) {
        const entry = deductions[i];
        try {
            await Product.updateOne(
                { productId: entry.productId },
                { $inc: { stock: entry.quantity } }
            );
        } catch (rollbackError) {
            console.error(
                `Failed to roll back stock for product ${entry.productId}: ${rollbackError.message}`
            );
        }
    }
};

export const deductOrderStockAtomically = async (aggregatedTargets) => {
    const appliedDeductions = [];

    try {
        for (const target of aggregatedTargets) {
            const updatedProduct = await Product.findOneAndUpdate(
                {
                    productId: target.productId,
                    isActive: true,
                    stock: { $gte: target.requestedQuantity }
                },
                { $inc: { stock: -target.requestedQuantity } },
                { new: true }
            );

            if (!updatedProduct) {
                await rollbackStockDeductions(appliedDeductions);

                const currentProduct = await Product.findOne({
                    productId: target.productId
                }).select('productId name stock isActive');

                return {
                    conflict: buildStockConflictPayload({
                        productId: target.productId,
                        name: currentProduct?.name || target.name,
                        requestedQuantity: target.requestedQuantity,
                        availableQuantity: currentProduct?.stock ?? 0,
                        isActive: Boolean(currentProduct?.isActive)
                    })
                };
            }

            appliedDeductions.push({
                productId: target.productId,
                quantity: target.requestedQuantity
            });
        }

        return { deductions: appliedDeductions };
    } catch (error) {
        await rollbackStockDeductions(appliedDeductions);
        throw error;
    }
};

export const createOrder = async (req, res) => {
    let appliedDeductions = [];

    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

        const requestedPaymentMethod =
            body.paymentMethod === undefined ? 'COD' : String(body.paymentMethod).trim().toUpperCase();
        if (requestedPaymentMethod !== 'COD') {
            return res.status(400).json({
                success: false,
                message: 'Only Cash on Delivery (COD) is currently supported'
            });
        }

        const itemsResult = await buildValidatedOrderItems(body.items);
        if (itemsResult.error) {
            return res.status(400).json({
                success: false,
                message: itemsResult.error
            });
        }

        const addressResult = validateShippingAddress(body.shippingAddress);
        if (addressResult.error) {
            return res.status(400).json({
                success: false,
                message: addressResult.error
            });
        }

        const pincodeVerification = await verifyIndianPincode(addressResult.value.pincode, {
            city: addressResult.value.city,
            state: addressResult.value.state
        });
        if (!pincodeVerification.valid) {
            return res.status(pincodeVerification.status).json({
                success: false,
                message: pincodeVerification.message
            });
        }

        const stockResult = await deductOrderStockAtomically(itemsResult.aggregatedTargets);
        if (stockResult.conflict) {
            return res.status(409).json(stockResult.conflict);
        }
        appliedDeductions = stockResult.deductions;

        const subtotal = itemsResult.value.reduce((sum, item) => sum + item.lineTotal, 0);
        const shippingCharge = STANDARD_COD_SHIPPING_CHARGE;
        const totalAmount = subtotal + shippingCharge;

        const order = await Order.create({
            user: req.user._id,
            orderNumber: generateOrderNumber(),
            items: itemsResult.value,
            shippingAddress: addressResult.value,
            subtotal,
            shippingCharge,
            totalAmount,
            paymentMethod: 'COD',
            paymentStatus: 'pending',
            orderStatus: 'placed'
        });

        return res.status(201).json({
            success: true,
            message: 'Order placed successfully',
            order: formatOrderResponse(order)
        });
    } catch (error) {
        await rollbackStockDeductions(appliedDeductions);

        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid order details';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Unable to place order right now. Please try again later.'
        });
    }
};

export const getMyOrders = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            orders: orders.map(formatOrderResponse)
        });
    } catch (error) {
        return next(error);
    }
};

export const getMyOrderById = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid order ID'
            });
        }

        const order = await Order.findById(id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }

        if (order.user.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to view this order'
            });
        }

        return res.status(200).json({
            success: true,
            order: formatOrderResponse(order)
        });
    } catch (error) {
        return next(error);
    }
};

const CANCELLABLE_ORDER_STATUSES = ['placed', 'confirmed'];

const aggregateCancellationQuantities = (items) => {
    if (!Array.isArray(items) || items.length === 0) {
        return [];
    }

    const aggregated = new Map();
    for (const item of items) {
        const productId = Number(item?.productId);
        const quantity = Number(item?.quantity);
        if (
            !Number.isInteger(productId) ||
            productId <= 0 ||
            !Number.isInteger(quantity) ||
            quantity <= 0
        ) {
            continue;
        }
        aggregated.set(productId, (aggregated.get(productId) || 0) + quantity);
    }

    return [...aggregated.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([productId, quantity]) => ({ productId, quantity }));
};

export const cancelOrder = async (req, res) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_ORDER_ID',
                message: 'Invalid order ID'
            });
        }

        const cancelledOrder = await Order.findOneAndUpdate(
            {
                _id: id,
                user: req.user._id,
                orderStatus: { $in: CANCELLABLE_ORDER_STATUSES }
            },
            { $set: { orderStatus: 'cancelled' } },
            { new: true }
        );

        if (!cancelledOrder) {
            const existingOrder = await Order.findById(id).select('user orderStatus');
            if (!existingOrder) {
                return res.status(404).json({
                    success: false,
                    code: 'ORDER_NOT_FOUND',
                    message: 'Order not found'
                });
            }

            if (existingOrder.user.toString() !== req.user._id.toString()) {
                return res.status(403).json({
                    success: false,
                    code: 'FORBIDDEN',
                    message: 'You do not have permission to cancel this order'
                });
            }

            if (existingOrder.orderStatus === 'cancelled') {
                return res.status(409).json({
                    success: false,
                    code: 'ORDER_ALREADY_CANCELLED',
                    message: 'This order has already been cancelled.'
                });
            }

            return res.status(409).json({
                success: false,
                code: 'ORDER_NOT_CANCELLABLE',
                message: `Orders with status "${existingOrder.orderStatus}" cannot be cancelled.`
            });
        }

        const restorationTargets = aggregateCancellationQuantities(cancelledOrder.items);
        for (const target of restorationTargets) {
            await Product.updateOne(
                { productId: target.productId },
                { $inc: { stock: target.quantity } }
            );
        }

        let finalOrder = cancelledOrder;
        let responseMessage = 'Order cancelled and stock restored successfully.';

        if (
            cancelledOrder.paymentMethod === 'RAZORPAY' &&
            cancelledOrder.paymentStatus === 'paid'
        ) {
            const refundPendingOrder = await Order.findOneAndUpdate(
                {
                    _id: cancelledOrder._id,
                    paymentMethod: 'RAZORPAY',
                    paymentStatus: 'paid'
                },
                { $set: { paymentStatus: 'refund_pending' } },
                { new: true }
            );
            if (refundPendingOrder) {
                finalOrder = refundPendingOrder;
                responseMessage =
                    'Order cancelled, stock restored, and refund marked as pending.';
            }
        }

        return res.status(200).json({
            success: true,
            message: responseMessage,
            order: formatOrderResponse(finalOrder)
        });
    } catch {
        return res.status(500).json({
            success: false,
            message: 'Unable to cancel order right now. Please try again later.'
        });
    }
};
