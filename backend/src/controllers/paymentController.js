import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Razorpay from 'razorpay';
import Order from '../models/Order.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Product from '../models/Product.js';
import { verifyIndianPincode } from '../services/pincodeService.js';
import {
    STANDARD_COD_SHIPPING_CHARGE,
    buildStockConflictPayload,
    buildValidatedOrderItems,
    deductOrderStockAtomically,
    formatOrderResponse,
    generateOrderNumber,
    rollbackStockDeductions,
    validateShippingAddress
} from './orderController.js';

const FORBIDDEN_CREATE_ORDER_FIELDS = new Set([
    'amount',
    'amountPaise',
    'totalAmount',
    'subtotal',
    'shippingCharge',
    'currency',
    'paymentStatus',
    'orderStatus',
    'user',
    'userId',
    'gatewayOrderId',
    'gatewayPaymentId'
]);

const getRazorpayConfig = () => {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';

    if (!keyId || !keySecret) {
        return {
            ok: false,
            status: 503,
            code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
            message:
                'Online payment is currently unavailable because Razorpay Test Mode is not configured. You can still place your order using Cash on Delivery (COD).'
        };
    }

    if (keyId.startsWith('rzp_live_')) {
        return {
            ok: false,
            status: 500,
            code: 'LIVE_MODE_NOT_ALLOWED',
            message:
                'Live Razorpay keys are not permitted. Configure Razorpay Test Mode credentials (rzp_test_...) only.'
        };
    }

    if (!keyId.startsWith('rzp_test_')) {
        return {
            ok: false,
            status: 500,
            code: 'INVALID_PAYMENT_KEY_MODE',
            message:
                'Invalid Razorpay Key ID format. Configure a valid Razorpay Test Mode Key ID (rzp_test_...).'
        };
    }

    return { ok: true, keyId, keySecret };
};

const createRazorpayClient = (req, config) => {
    if (req.app?.locals?.razorpayClient) {
        return req.app.locals.razorpayClient;
    }

    return new Razorpay({
        key_id: config.keyId,
        key_secret: config.keySecret
    });
};

const verifyHmacHexSignature = (expectedHex, receivedSignature) => {
    if (typeof receivedSignature !== 'string') return false;
    const cleanReceived = receivedSignature.trim();
    if (!/^[a-f0-9]+$/i.test(cleanReceived) || cleanReceived.length !== expectedHex.length) {
        return false;
    }

    return crypto.timingSafeEqual(
        Buffer.from(expectedHex, 'utf8'),
        Buffer.from(cleanReceived.toLowerCase(), 'utf8')
    );
};

const buildAggregatedTargetsFromItems = (items = []) => {
    const aggregated = new Map();
    for (const item of items) {
        const productId = Number(item.productId);
        const qty = Number(item.quantity);
        const existing = aggregated.get(productId);
        if (existing) {
            existing.requestedQuantity += qty;
        } else {
            aggregated.set(productId, {
                productId,
                name: item.name,
                requestedQuantity: qty
            });
        }
    }

    return [...aggregated.values()].sort((a, b) => a.productId - b.productId);
};

const checkStockAvailabilityWithoutDeduction = async (aggregatedTargets) => {
    const productIds = aggregatedTargets.map((t) => t.productId);
    const docs = await Product.find({ productId: { $in: productIds } }).select(
        'productId name stock isActive'
    );
    const docById = new Map(docs.map((doc) => [doc.productId, doc]));

    for (const target of aggregatedTargets) {
        const doc = docById.get(target.productId);
        if (!doc || !doc.isActive || doc.stock < target.requestedQuantity) {
            return buildStockConflictPayload({
                productId: target.productId,
                name: doc?.name || target.name,
                requestedQuantity: target.requestedQuantity,
                availableQuantity: doc?.stock ?? 0,
                isActive: Boolean(doc?.isActive)
            });
        }
    }

    return null;
};

const finalizeVerifiedRazorpayPayment = async ({
    gatewayOrderId,
    gatewayPaymentId,
    expectedUserId = null,
    webhookEventKey = '',
    expectedAmountPaise = null
}) => {
    const existingAttempt = await PaymentAttempt.findOne({ gatewayOrderId });
    if (!existingAttempt) {
        return {
            status: 404,
            body: {
                success: false,
                code: 'PAYMENT_RECORD_NOT_FOUND',
                message: 'Payment order record not found.'
            }
        };
    }

    if (
        expectedUserId &&
        existingAttempt.user.toString() !== expectedUserId.toString()
    ) {
        return {
            status: 403,
            body: {
                success: false,
                code: 'FORBIDDEN',
                message: 'You do not have permission to verify this payment.'
            }
        };
    }

    if (
        typeof expectedAmountPaise === 'number' &&
        expectedAmountPaise !== existingAttempt.amountPaise
    ) {
        return {
            status: 400,
            body: {
                success: false,
                code: 'PAYMENT_AMOUNT_MISMATCH',
                message: 'Captured payment amount does not match the order total.'
            }
        };
    }

    if (existingAttempt.status === 'paid' && existingAttempt.order) {
        if (
            existingAttempt.gatewayPaymentId &&
            gatewayPaymentId &&
            existingAttempt.gatewayPaymentId !== gatewayPaymentId
        ) {
            return {
                status: 409,
                body: {
                    success: false,
                    code: 'PAYMENT_ALREADY_VERIFIED',
                    message: 'This payment order has already been verified with another payment ID.'
                }
            };
        }

        const existingOrder = await Order.findById(existingAttempt.order);
        if (webhookEventKey) {
            await PaymentAttempt.updateOne(
                { _id: existingAttempt._id },
                { $addToSet: { processedWebhookEvents: webhookEventKey } }
            );
        }

        return {
            status: 200,
            body: {
                success: true,
                alreadyVerified: true,
                message: 'Payment already verified.',
                order: existingOrder ? formatOrderResponse(existingOrder) : null
            }
        };
    }

    if (existingAttempt.status === 'failed') {
        return {
            status: 400,
            body: {
                success: false,
                code: 'PAYMENT_FAILED',
                message: 'This payment failed and cannot be marked as paid.'
            }
        };
    }

    const claimedAttempt = await PaymentAttempt.findOneAndUpdate(
        {
            _id: existingAttempt._id,
            ...(expectedUserId ? { user: expectedUserId } : {}),
            status: 'created'
        },
        {
            $set: {
                status: 'processing',
                gatewayPaymentId
            }
        },
        { new: true }
    );

    if (!claimedAttempt) {
        const refreshed = await PaymentAttempt.findById(existingAttempt._id);
        if (refreshed?.status === 'paid' && refreshed.order) {
            const existingOrder = await Order.findById(refreshed.order);
            if (webhookEventKey) {
                await PaymentAttempt.updateOne(
                    { _id: refreshed._id },
                    { $addToSet: { processedWebhookEvents: webhookEventKey } }
                );
            }
            return {
                status: 200,
                body: {
                    success: true,
                    alreadyVerified: true,
                    message: 'Payment already verified.',
                    order: existingOrder ? formatOrderResponse(existingOrder) : null
                }
            };
        }

        if (refreshed?.status === 'processing') {
            return {
                status: 409,
                body: {
                    success: false,
                    code: 'PAYMENT_VERIFICATION_IN_PROGRESS',
                    message: 'Payment verification is already in progress.'
                }
            };
        }

        return {
            status: 400,
            body: {
                success: false,
                code: 'PAYMENT_NOT_VERIFIABLE',
                message: 'Payment could not be verified.'
            }
        };
    }

    let appliedDeductions = [];
    try {
        const aggregatedTargets = buildAggregatedTargetsFromItems(claimedAttempt.items);
        const stockResult = await deductOrderStockAtomically(aggregatedTargets);

        if (stockResult.conflict) {
            await PaymentAttempt.updateOne(
                { _id: claimedAttempt._id },
                {
                    $set: {
                        status: 'failed',
                        failureReason: stockResult.conflict.message
                    },
                    ...(webhookEventKey
                        ? { $addToSet: { processedWebhookEvents: webhookEventKey } }
                        : {})
                }
            );
            return {
                status: 409,
                body: stockResult.conflict
            };
        }

        appliedDeductions = stockResult.deductions;
        const paidAt = new Date();

        const order = await Order.create({
            user: claimedAttempt.user,
            orderNumber: generateOrderNumber(),
            items: claimedAttempt.items,
            shippingAddress: claimedAttempt.shippingAddress,
            subtotal: claimedAttempt.subtotal,
            shippingCharge: claimedAttempt.shippingCharge,
            totalAmount: claimedAttempt.totalAmount,
            paymentMethod: 'RAZORPAY',
            paymentStatus: 'paid',
            gatewayOrderId: claimedAttempt.gatewayOrderId,
            gatewayPaymentId,
            paidAt,
            orderStatus: 'confirmed'
        });

        await PaymentAttempt.updateOne(
            { _id: claimedAttempt._id },
            {
                $set: {
                    status: 'paid',
                    gatewayPaymentId,
                    order: order._id,
                    paidAt
                },
                ...(webhookEventKey
                    ? { $addToSet: { processedWebhookEvents: webhookEventKey } }
                    : {})
            }
        );

        return {
            status: 200,
            body: {
                success: true,
                message: 'Payment verified and order placed successfully.',
                order: formatOrderResponse(order)
            }
        };
    } catch (error) {
        await rollbackStockDeductions(appliedDeductions);

        if (error.code === 11000) {
            const existingOrder = await Order.findOne({
                gatewayOrderId: claimedAttempt.gatewayOrderId
            });
            if (existingOrder) {
                return {
                    status: 200,
                    body: {
                        success: true,
                        alreadyVerified: true,
                        message: 'Payment already verified.',
                        order: formatOrderResponse(existingOrder)
                    }
                };
            }
        }

        await PaymentAttempt.updateOne(
            { _id: claimedAttempt._id, status: 'processing' },
            {
                $set: { status: 'created' },
                $unset: { gatewayPaymentId: '' }
            }
        );

        return {
            status: 500,
            body: {
                success: false,
                message: 'Unable to complete payment verification right now. Please try again.'
            }
        };
    }
};

export const createRazorpayOrder = async (req, res) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const config = getRazorpayConfig();
        if (!config.ok) {
            return res.status(config.status).json({
                success: false,
                code: config.code,
                message: config.message
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid payment order payload.'
            });
        }

        const tamperedKeys = Object.keys(body).filter((key) =>
            FORBIDDEN_CREATE_ORDER_FIELDS.has(key)
        );
        if (tamperedKeys.length > 0) {
            return res.status(400).json({
                success: false,
                code: 'TAMPERED_AMOUNT_REJECTED',
                message: 'Client-supplied payment amounts or statuses are not allowed.'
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
            return res.status(pincodeVerification.status || 400).json({
                success: false,
                message: pincodeVerification.message
            });
        }

        const stockConflict = await checkStockAvailabilityWithoutDeduction(
            itemsResult.aggregatedTargets
        );
        if (stockConflict) {
            return res.status(409).json(stockConflict);
        }

        const subtotal = itemsResult.value.reduce((sum, item) => sum + item.lineTotal, 0);
        const shippingCharge = STANDARD_COD_SHIPPING_CHARGE;
        const totalAmount = subtotal + shippingCharge;
        const amountPaise = Math.round(totalAmount * 100);

        if (!Number.isInteger(amountPaise) || amountPaise < 100) {
            return res.status(400).json({
                success: false,
                message: 'Order total must be at least ₹1 for online payment.'
            });
        }

        const idempotencyKey =
            typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
                ? body.idempotencyKey.trim().slice(0, 80)
                : '';

        if (idempotencyKey) {
            const existingAttempt = await PaymentAttempt.findOne({
                user: req.user._id,
                idempotencyKey
            });
            if (existingAttempt) {
                if (
                    existingAttempt.status === 'created' &&
                    existingAttempt.amountPaise === amountPaise
                ) {
                    return res.status(200).json({
                        success: true,
                        keyId: config.keyId,
                        razorpayOrderId: existingAttempt.gatewayOrderId,
                        amount: existingAttempt.amountPaise,
                        totalAmount: existingAttempt.totalAmount,
                        currency: existingAttempt.currency
                    });
                }

                if (existingAttempt.status === 'paid') {
                    return res.status(409).json({
                        success: false,
                        code: 'PAYMENT_ALREADY_VERIFIED',
                        message: 'This payment request has already been completed.'
                    });
                }

                return res.status(409).json({
                    success: false,
                    code: 'IDEMPOTENCY_KEY_CONFLICT',
                    message:
                        'This checkout session has expired or changed. Please retry payment to start a fresh attempt.'
                });
            }
        }

        const razorpayClient = createRazorpayClient(req, config);
        const receipt = `hb_${crypto.randomBytes(8).toString('hex')}`;
        const razorpayOrder = await razorpayClient.orders.create({
            amount: amountPaise,
            currency: 'INR',
            receipt,
            notes: {
                userId: req.user._id.toString()
            }
        });

        if (!razorpayOrder?.id) {
            return res.status(502).json({
                success: false,
                message: 'Failed to create Razorpay payment order. Please try again.'
            });
        }

        await PaymentAttempt.create({
            user: req.user._id,
            gatewayOrderId: razorpayOrder.id,
            ...(idempotencyKey ? { idempotencyKey } : {}),
            amountPaise,
            currency: razorpayOrder.currency || 'INR',
            items: itemsResult.value,
            shippingAddress: addressResult.value,
            subtotal,
            shippingCharge,
            totalAmount,
            status: 'created'
        });

        return res.status(201).json({
            success: true,
            keyId: config.keyId,
            razorpayOrderId: razorpayOrder.id,
            amount: amountPaise,
            totalAmount,
            currency: razorpayOrder.currency || 'INR'
        });
    } catch (error) {
        if (error?.statusCode >= 400 && error?.statusCode < 500) {
            return res.status(400).json({
                success: false,
                message: 'Unable to initiate Razorpay payment with the provided details.'
            });
        }
        return res.status(500).json({
            success: false,
            message: 'Unable to initiate online payment right now. Please try again or choose COD.'
        });
    }
};

export const verifyRazorpayPayment = async (req, res) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const config = getRazorpayConfig();
        if (!config.ok) {
            return res.status(config.status).json({
                success: false,
                code: config.code,
                message: config.message
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid payment verification payload.'
            });
        }

        const gatewayOrderId =
            typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
        const gatewayPaymentId =
            typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
        const signature =
            typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

        if (!gatewayOrderId || !gatewayPaymentId || !signature) {
            return res.status(400).json({
                success: false,
                code: 'MISSING_PAYMENT_DETAILS',
                message: 'Razorpay order ID, payment ID, and signature are required.'
            });
        }

        const expectedSignature = crypto
            .createHmac('sha256', config.keySecret)
            .update(`${gatewayOrderId}|${gatewayPaymentId}`)
            .digest('hex');

        if (!verifyHmacHexSignature(expectedSignature, signature)) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_PAYMENT_SIGNATURE',
                message: 'Payment signature verification failed.'
            });
        }

        const result = await finalizeVerifiedRazorpayPayment({
            gatewayOrderId,
            gatewayPaymentId,
            expectedUserId: req.user._id
        });

        return res.status(result.status).json(result.body);
    } catch {
        return res.status(500).json({
            success: false,
            message: 'Unable to verify payment right now. Please try again.'
        });
    }
};

export const handleRazorpayWebhook = async (req, res) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
        if (!webhookSecret) {
            return res.status(503).json({
                success: false,
                code: 'WEBHOOK_NOT_CONFIGURED',
                message: 'Razorpay webhook secret is not configured.'
            });
        }

        const rawBody = Buffer.isBuffer(req.rawBody)
            ? req.rawBody
            : Buffer.isBuffer(req.body)
              ? req.body
              : null;
        const signatureHeader = req.headers['x-razorpay-signature'];

        if (!rawBody || typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
            return res.status(401).json({
                success: false,
                code: 'INVALID_WEBHOOK_SIGNATURE',
                message: 'Missing or invalid webhook signature.'
            });
        }

        const expectedSignature = crypto
            .createHmac('sha256', webhookSecret)
            .update(rawBody)
            .digest('hex');

        if (!verifyHmacHexSignature(expectedSignature, signatureHeader)) {
            return res.status(401).json({
                success: false,
                code: 'INVALID_WEBHOOK_SIGNATURE',
                message: 'Invalid webhook signature.'
            });
        }

        let eventPayload;
        try {
            eventPayload = JSON.parse(rawBody.toString('utf8'));
        } catch {
            return res.status(400).json({
                success: false,
                message: 'Invalid JSON webhook payload.'
            });
        }

        const eventName = typeof eventPayload?.event === 'string' ? eventPayload.event.trim() : '';
        const paymentEntity = eventPayload?.payload?.payment?.entity || {};
        const gatewayOrderId =
            typeof paymentEntity?.order_id === 'string' ? paymentEntity.order_id.trim() : '';
        const gatewayPaymentId =
            typeof paymentEntity?.id === 'string' ? paymentEntity.id.trim() : '';

        if (!gatewayOrderId) {
            return res.status(200).json({ success: true, received: true, ignored: true });
        }

        const headerEventId =
            typeof req.headers['x-razorpay-event-id'] === 'string'
                ? req.headers['x-razorpay-event-id'].trim()
                : '';
        const eventKey = headerEventId || `${eventName}:${gatewayOrderId}:${gatewayPaymentId}`;

        const alreadyProcessed = await PaymentAttempt.exists({
            gatewayOrderId,
            processedWebhookEvents: eventKey
        });
        if (alreadyProcessed) {
            return res.status(200).json({ success: true, received: true, duplicate: true });
        }

        if (eventName === 'payment.captured') {
            if (!gatewayPaymentId) {
                return res.status(400).json({
                    success: false,
                    message: 'Missing payment ID in payment.captured webhook.'
                });
            }

            const result = await finalizeVerifiedRazorpayPayment({
                gatewayOrderId,
                gatewayPaymentId,
                webhookEventKey: eventKey,
                expectedAmountPaise:
                    typeof paymentEntity.amount === 'number' ? paymentEntity.amount : null
            });

            if (result.status >= 400 && result.status !== 404) {
                return res.status(result.status).json(result.body);
            }

            return res.status(200).json({
                success: true,
                received: true
            });
        }

        if (eventName === 'payment.failed') {
            const failureReason =
                typeof paymentEntity?.error_description === 'string'
                    ? paymentEntity.error_description.trim().slice(0, 200)
                    : 'Payment failed at gateway';

            await PaymentAttempt.updateOne(
                { gatewayOrderId, status: 'created' },
                {
                    $set: {
                        status: 'failed',
                        ...(gatewayPaymentId ? { gatewayPaymentId } : {}),
                        failureReason
                    },
                    $addToSet: { processedWebhookEvents: eventKey }
                }
            );

            await PaymentAttempt.updateOne(
                { gatewayOrderId },
                { $addToSet: { processedWebhookEvents: eventKey } }
            );

            return res.status(200).json({
                success: true,
                received: true
            });
        }

        await PaymentAttempt.updateOne(
            { gatewayOrderId },
            { $addToSet: { processedWebhookEvents: eventKey } }
        );

        return res.status(200).json({
            success: true,
            received: true,
            ignored: true
        });
    } catch {
        return res.status(500).json({
            success: false,
            message: 'Unable to process webhook right now.'
        });
    }
};
