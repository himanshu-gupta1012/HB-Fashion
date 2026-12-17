import 'dotenv/config';
import crypto from 'node:crypto';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import Order from '../src/models/Order.js';
import PaymentAttempt from '../src/models/PaymentAttempt.js';
import Product from '../src/models/Product.js';
import { seedProducts } from '../src/seed/seedProducts.js';
import { clearPincodeCache } from '../src/services/pincodeService.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(
    /\/([^/?]+)(\?.*)?$/,
    '/hb-fashion-payments-test$2'
);

const TEST_KEY_ID = 'rzp_test_hbfashion12345';
const TEST_KEY_SECRET = 'rzp_test_secret_not_real_987654';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_secret_not_real_123456';

const originalJwtSecret = process.env.JWT_SECRET;
const originalRazorpayKeyId = process.env.RAZORPAY_KEY_ID;
const originalRazorpayKeySecret = process.env.RAZORPAY_KEY_SECRET;
const originalRazorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
const originalFetch = globalThis.fetch;

let appInstance;
let server;
let baseUrl;

const isPincodeDirectoryUrl = (urlStr) =>
    urlStr.startsWith('https://aniket-thapa.github.io/india-pincode-api/pincodes/') ||
    urlStr.startsWith('https://cdn.jsdelivr.net/gh/aniket-thapa/india-pincode-api@main/pincodes/');

const extractPincodeFromUrl = (urlStr) => urlStr.split('/').pop().replace(/\.json$/i, '');

const stubPostalDirectory = () => {
    globalThis.fetch = async (url, init) => {
        const urlStr = String(url);
        if (isPincodeDirectoryUrl(urlStr)) {
            const pincode = extractPincodeFromUrl(urlStr);
            if (pincode === '560038') {
                return new Response(
                    JSON.stringify({
                        state: 'KARNATAKA',
                        district: 'BENGALURU URBAN',
                        offices: [
                            {
                                officeName: 'Indiranagar S.O (Bengaluru)',
                                stateName: 'KARNATAKA',
                                districtName: 'BENGALURU URBAN'
                            }
                        ]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return new Response('Not Found', { status: 404 });
        }
        return originalFetch(url, init);
    };
};

const signCheckoutPayload = (orderId, paymentId, secret = TEST_KEY_SECRET) =>
    crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

const signWebhookBody = (rawBody, secret = TEST_WEBHOOK_SECRET) =>
    crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

const requestJson = async (method, path, { body, token } = {}) => {
    const headers = {};
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json();
    return { status: response.status, data };
};

const createUserAndLogin = async (email, name = 'Test Shopper') => {
    await requestJson('POST', '/api/auth/signup', {
        body: {
            name,
            email,
            phone: '9876543210',
            password: 'Password123!'
        }
    });
    const loginRes = await requestJson('POST', '/api/auth/login', {
        body: { email, password: 'Password123!' }
    });
    return {
        token: loginRes.data.token,
        user: loginRes.data.user
    };
};

const validShippingAddress = {
    fullName: 'Aarav Mehta',
    email: 'aarav@example.com',
    phone: '9876543210',
    address: '42 MG Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038'
};

describe('Razorpay Payment Gateway API (TEST MODE ONLY)', () => {
    before(async () => {
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-payments-tests';

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await User.syncIndexes();
        await Order.syncIndexes();
        await PaymentAttempt.syncIndexes();
        await Product.syncIndexes();

        appInstance = createApp({
            rateLimits: {
                auth: { limit: 200, windowMs: 60_000 },
                orders: { limit: 200, windowMs: 60_000 }
            }
        });

        await new Promise((resolve) => {
            server = appInstance.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        globalThis.fetch = originalFetch;
        clearPincodeCache();
        process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
        process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
        process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
        delete appInstance.locals.razorpayClient;

        await Order.deleteMany({});
        await PaymentAttempt.deleteMany({});
        await User.deleteMany({});
        await Product.deleteMany({});
        await seedProducts();
        stubPostalDirectory();
    });

    after(async () => {
        globalThis.fetch = originalFetch;
        clearPincodeCache();
        process.env.RAZORPAY_KEY_ID = originalRazorpayKeyId;
        process.env.RAZORPAY_KEY_SECRET = originalRazorpayKeySecret;
        process.env.RAZORPAY_WEBHOOK_SECRET = originalRazorpayWebhookSecret;
        delete appInstance.locals.razorpayClient;

        await Order.deleteMany({});
        await PaymentAttempt.deleteMany({});
        await User.deleteMany({});
        await Product.deleteMany({});
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('rejects unauthenticated requests, missing, non-test, or live Razorpay configuration safely without breaking COD checkout', async () => {
        const unauthCreate = await requestJson('POST', '/api/payments/create-order', {
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(unauthCreate.status, 401);

        const unauthVerify = await requestJson('POST', '/api/payments/verify', {
            body: {
                razorpay_order_id: 'order_1',
                razorpay_payment_id: 'pay_1',
                razorpay_signature: 'sig_1'
            }
        });
        assert.equal(unauthVerify.status, 401);

        const { token } = await createUserAndLogin('config.pay@example.com');

        process.env.RAZORPAY_KEY_ID = '';
        process.env.RAZORPAY_KEY_SECRET = '';
        const missingRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(missingRes.status, 503);
        assert.equal(missingRes.data.code, 'PAYMENT_GATEWAY_NOT_CONFIGURED');

        process.env.RAZORPAY_KEY_ID = 'rzp_live_forbidden_key';
        process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
        const liveRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(liveRes.status, 500);
        assert.equal(liveRes.data.code, 'LIVE_MODE_NOT_ALLOWED');

        process.env.RAZORPAY_KEY_ID = 'invalid_placeholder_key';
        process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
        const invalidFormatRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(invalidFormatRes.status, 500);
        assert.equal(invalidFormatRes.data.code, 'INVALID_PAYMENT_KEY_MODE');

        // COD checkout still works while Razorpay is unconfigured
        process.env.RAZORPAY_KEY_ID = '';
        const codRes = await requestJson('POST', '/api/orders', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1, selectedSize: 'M' }],
                shippingAddress: validShippingAddress,
                paymentMethod: 'COD'
            }
        });
        assert.equal(codRes.status, 201);
        assert.equal(codRes.data.order.paymentMethod, 'COD');
        assert.equal(codRes.data.order.paymentStatus, 'pending');
    });

    it('creates Razorpay order with server-calculated paise amount, rejects tampering/invalid/insufficient stock', async () => {
        const { token } = await createUserAndLogin('create.pay@example.com');

        let sdkCalls = [];
        appInstance.locals.razorpayClient = {
            orders: {
                create: async (opts) => {
                    sdkCalls.push(opts);
                    return {
                        id: `order_rzp_test_100${sdkCalls.length}`,
                        amount: opts.amount,
                        currency: 'INR'
                    };
                }
            }
        };

        // Top-level amount tampering rejected
        const tamperedTopRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 2 }],
                shippingAddress: validShippingAddress,
                amount: 100,
                totalAmount: 1
            }
        });
        assert.equal(tamperedTopRes.status, 400);
        assert.equal(tamperedTopRes.data.code, 'TAMPERED_AMOUNT_REJECTED');

        // Invalid product / quantity rejected
        const badQtyRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 0 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(badQtyRes.status, 400);

        const unknownProdRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 999999, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(unknownProdRes.status, 400);

        // Insufficient stock rejected with 409 without creating Razorpay order
        await Product.updateOne({ productId: 1 }, { $set: { stock: 1 } });
        const lowStockRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 3 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(lowStockRes.status, 409);
        assert.equal(lowStockRes.data.code, 'INSUFFICIENT_STOCK');
        assert.equal(sdkCalls.length, 0);

        // Restore stock and test item-level price tampering (Product 1=799, Product 201=1499 -> 2*799+1499 = 3097 INR = 309700 paise)
        await Product.updateOne({ productId: 1 }, { $set: { stock: 25 } });
        const createRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [
                    { productId: 1, quantity: 2, selectedSize: 'M', price: 1, unitPrice: 1 },
                    { productId: 201, quantity: 1, selectedSize: 'L', price: 2 }
                ],
                shippingAddress: validShippingAddress
            }
        });

        assert.equal(createRes.status, 201);
        assert.equal(createRes.data.keyId, TEST_KEY_ID);
        assert.equal(createRes.data.razorpayOrderId, 'order_rzp_test_1001');
        assert.equal(createRes.data.amount, 309700);
        assert.equal(createRes.data.totalAmount, 3097);
        assert.equal(createRes.data.currency, 'INR');
        assert.equal(JSON.stringify(createRes.data).includes(TEST_KEY_SECRET), false);
        assert.equal(sdkCalls.length, 1);
        assert.equal(sdkCalls[0].amount, 309700);
        assert.equal(sdkCalls[0].currency, 'INR');

        // Stock is not deducted before verification
        const p1 = await Product.findOne({ productId: 1 });
        assert.equal(p1.stock, 25);

        // Idempotency key returns existing gateway order without calling SDK again,
        // and rejects reuse if cart total changes
        const idemRes1 = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress,
                idempotencyKey: 'idem-key-test-1'
            }
        });
        assert.equal(idemRes1.status, 201);
        assert.equal(sdkCalls.length, 2);

        const idemRes2 = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress,
                idempotencyKey: 'idem-key-test-1'
            }
        });
        assert.equal(idemRes2.status, 200);
        assert.equal(idemRes2.data.razorpayOrderId, idemRes1.data.razorpayOrderId);
        assert.equal(sdkCalls.length, 2);

        const idemChangedRes = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 2 }],
                shippingAddress: validShippingAddress,
                idempotencyKey: 'idem-key-test-1'
            }
        });
        assert.equal(idemChangedRes.status, 409);
        assert.equal(idemChangedRes.data.code, 'IDEMPOTENCY_KEY_CONFLICT');
        assert.equal(sdkCalls.length, 2);
    });

    it('verifies HMAC signature, creates paid order once, deducts stock once, and rejects invalid/wrong-user/wrong-order/duplicate verification', async () => {
        const userA = await createUserAndLogin('verify.a@example.com', 'User A');
        const userB = await createUserAndLogin('verify.b@example.com', 'User B');

        appInstance.locals.razorpayClient = {
            orders: {
                create: async (opts) => ({
                    id: 'order_rzp_verify_1',
                    amount: opts.amount,
                    currency: 'INR'
                })
            }
        };

        const createRes = await requestJson('POST', '/api/payments/create-order', {
            token: userA.token,
            body: {
                items: [{ productId: 1, quantity: 3, selectedSize: 'M' }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(createRes.status, 201);

        // Invalid signature never creates paid order or deducts stock
        const badSigRes = await requestJson('POST', '/api/payments/verify', {
            token: userA.token,
            body: {
                razorpay_order_id: 'order_rzp_verify_1',
                razorpay_payment_id: 'pay_rzp_test_1',
                razorpay_signature: 'deadbeef'.repeat(8)
            }
        });
        assert.equal(badSigRes.status, 400);
        assert.equal(badSigRes.data.code, 'INVALID_PAYMENT_SIGNATURE');
        assert.equal(await Order.countDocuments({}), 0);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 25);

        // Wrong gateway order ID
        const wrongOrderSig = signCheckoutPayload('order_unknown_999', 'pay_rzp_test_1');
        const wrongOrderRes = await requestJson('POST', '/api/payments/verify', {
            token: userA.token,
            body: {
                razorpay_order_id: 'order_unknown_999',
                razorpay_payment_id: 'pay_rzp_test_1',
                razorpay_signature: wrongOrderSig
            }
        });
        assert.equal(wrongOrderRes.status, 404);

        // Wrong user attempting to verify User A's payment
        const validSig = signCheckoutPayload('order_rzp_verify_1', 'pay_rzp_test_1');
        const wrongUserRes = await requestJson('POST', '/api/payments/verify', {
            token: userB.token,
            body: {
                razorpay_order_id: 'order_rzp_verify_1',
                razorpay_payment_id: 'pay_rzp_test_1',
                razorpay_signature: validSig
            }
        });
        assert.equal(wrongUserRes.status, 403);
        assert.equal(await Order.countDocuments({}), 0);

        // Concurrent duplicate verification: only 1 order created and stock deducted once (25 -> 22)
        const [v1, v2] = await Promise.all([
            requestJson('POST', '/api/payments/verify', {
                token: userA.token,
                body: {
                    razorpay_order_id: 'order_rzp_verify_1',
                    razorpay_payment_id: 'pay_rzp_test_1',
                    razorpay_signature: validSig
                }
            }),
            requestJson('POST', '/api/payments/verify', {
                token: userA.token,
                body: {
                    razorpay_order_id: 'order_rzp_verify_1',
                    razorpay_payment_id: 'pay_rzp_test_1',
                    razorpay_signature: validSig
                }
            })
        ]);

        const statuses = [v1.status, v2.status];
        assert.ok(statuses.includes(200), `Expected at least one 200, got ${statuses}`);
        for (const res of [v1, v2]) {
            assert.ok(
                res.status === 200 ||
                    (res.status === 409 && res.data.code === 'PAYMENT_VERIFICATION_IN_PROGRESS'),
                `Unexpected concurrent verify response: ${res.status} ${JSON.stringify(res.data)}`
            );
        }

        // Subsequent duplicate verification returns existing paid order idempotently
        const sequentialDup = await requestJson('POST', '/api/payments/verify', {
            token: userA.token,
            body: {
                razorpay_order_id: 'order_rzp_verify_1',
                razorpay_payment_id: 'pay_rzp_test_1',
                razorpay_signature: validSig
            }
        });
        assert.equal(sequentialDup.status, 200);
        assert.equal(sequentialDup.data.alreadyVerified, true);

        const orders = await Order.find({ user: userA.user.id });
        assert.equal(orders.length, 1);
        assert.equal(orders[0].paymentMethod, 'RAZORPAY');
        assert.equal(orders[0].paymentStatus, 'paid');
        assert.equal(orders[0].orderStatus, 'confirmed');
        assert.equal(orders[0].gatewayOrderId, 'order_rzp_verify_1');
        assert.equal(orders[0].gatewayPaymentId, 'pay_rzp_test_1');
        assert.ok(orders[0].paidAt);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 22);

        // User B cannot view or cancel User A's paid order
        const userBGet = await requestJson('GET', `/api/orders/${orders[0]._id}`, {
            token: userB.token
        });
        assert.equal(userBGet.status, 403);

        // Cancelling User A's paid Razorpay order restores stock once (22 -> 25),
        // marks paymentStatus 'refund_pending' (not 'refunded'), and preserves payment history
        const cancelRes = await requestJson('PATCH', `/api/orders/${orders[0]._id}/cancel`, {
            token: userA.token
        });
        assert.equal(cancelRes.status, 200);
        assert.equal(cancelRes.data.order.orderStatus, 'cancelled');
        assert.equal(cancelRes.data.order.paymentStatus, 'refund_pending');
        assert.equal(cancelRes.data.order.gatewayOrderId, 'order_rzp_verify_1');
        assert.equal(cancelRes.data.order.gatewayPaymentId, 'pay_rzp_test_1');
        assert.ok(cancelRes.data.order.paidAt);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 25);

        // Repeat cancellation cannot restore stock again
        const repeatCancelRes = await requestJson('PATCH', `/api/orders/${orders[0]._id}/cancel`, {
            token: userA.token
        });
        assert.equal(repeatCancelRes.status, 409);
        assert.equal(repeatCancelRes.data.code, 'ORDER_ALREADY_CANCELLED');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 25);
    });

    it('validates webhook raw-body signatures, enforces idempotency, and handles payment.failed safely', async () => {
        const { token } = await createUserAndLogin('webhook.pay@example.com');

        let nextOrderCounter = 1;
        appInstance.locals.razorpayClient = {
            orders: {
                create: async (opts) => {
                    const id = `order_rzp_wh_${nextOrderCounter}`;
                    nextOrderCounter += 1;
                    return { id, amount: opts.amount, currency: 'INR' };
                }
            }
        };

        // 1. Unsigned / tampered webhook is rejected with 401
        const badRaw = JSON.stringify({ event: 'payment.captured', payload: {} });
        const badWebhookRes = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': 'invalid-sig'
            },
            body: badRaw
        });
        assert.equal(badWebhookRes.status, 401);

        // 2. payment.captured webhook creates order once and ignores duplicate replay
        const create1 = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 2 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(create1.status, 201);

        const capturedBody = JSON.stringify({
            event: 'payment.captured',
            payload: {
                payment: {
                    entity: {
                        id: 'pay_wh_captured_1',
                        order_id: create1.data.razorpayOrderId,
                        amount: create1.data.amount
                    }
                }
            }
        });
        const capturedSig = signWebhookBody(Buffer.from(capturedBody, 'utf8'));

        const wh1 = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': capturedSig,
                'x-razorpay-event-id': 'evt_cap_1'
            },
            body: capturedBody
        });
        assert.equal(wh1.status, 200);
        assert.equal(await Order.countDocuments({ gatewayOrderId: create1.data.razorpayOrderId }), 1);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 23);

        // Replay webhook + client verify: no duplicate order or stock deduction
        const whReplay = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': capturedSig,
                'x-razorpay-event-id': 'evt_cap_1'
            },
            body: capturedBody
        });
        assert.equal(whReplay.status, 200);
        const whReplayData = await whReplay.json();
        assert.equal(whReplayData.duplicate, true);

        const lateVerify = await requestJson('POST', '/api/payments/verify', {
            token,
            body: {
                razorpay_order_id: create1.data.razorpayOrderId,
                razorpay_payment_id: 'pay_wh_captured_1',
                razorpay_signature: signCheckoutPayload(
                    create1.data.razorpayOrderId,
                    'pay_wh_captured_1'
                )
            }
        });
        assert.equal(lateVerify.status, 200);
        assert.equal(lateVerify.data.alreadyVerified, true);
        assert.equal(await Order.countDocuments({ gatewayOrderId: create1.data.razorpayOrderId }), 1);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 23);

        // 3. payment.failed marks attempt failed and cannot later be verified as paid
        const create2 = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(create2.status, 201);

        const failedBody = JSON.stringify({
            event: 'payment.failed',
            payload: {
                payment: {
                    entity: {
                        id: 'pay_wh_failed_2',
                        order_id: create2.data.razorpayOrderId,
                        error_description: 'Payment declined by bank'
                    }
                }
            }
        });
        const failedSig = signWebhookBody(Buffer.from(failedBody, 'utf8'));
        const whFail = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': failedSig,
                'x-razorpay-event-id': 'evt_fail_2'
            },
            body: failedBody
        });
        assert.equal(whFail.status, 200);

        const verifyFailedRes = await requestJson('POST', '/api/payments/verify', {
            token,
            body: {
                razorpay_order_id: create2.data.razorpayOrderId,
                razorpay_payment_id: 'pay_wh_failed_2',
                razorpay_signature: signCheckoutPayload(
                    create2.data.razorpayOrderId,
                    'pay_wh_failed_2'
                )
            }
        });
        assert.equal(verifyFailedRes.status, 400);
        assert.equal(verifyFailedRes.data.code, 'PAYMENT_FAILED');
        assert.equal(await Order.countDocuments({ gatewayOrderId: create2.data.razorpayOrderId }), 0);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 23);

        // 4. payment.captured webhook with mismatched amount is rejected cleanly
        const create3 = await requestJson('POST', '/api/payments/create-order', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            }
        });
        assert.equal(create3.status, 201);

        const mismatchBody = JSON.stringify({
            event: 'payment.captured',
            payload: {
                payment: {
                    entity: {
                        id: 'pay_wh_mismatch_3',
                        order_id: create3.data.razorpayOrderId,
                        amount: 100
                    }
                }
            }
        });
        const whMismatch = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': signWebhookBody(Buffer.from(mismatchBody, 'utf8')),
                'x-razorpay-event-id': 'evt_mismatch_3'
            },
            body: mismatchBody
        });
        assert.equal(whMismatch.status, 400);
        const whMismatchData = await whMismatch.json();
        assert.equal(whMismatchData.code, 'PAYMENT_AMOUNT_MISMATCH');
        assert.equal(await Order.countDocuments({ gatewayOrderId: create3.data.razorpayOrderId }), 0);

        // 5. Missing webhook secret returns 503 WEBHOOK_NOT_CONFIGURED
        process.env.RAZORPAY_WEBHOOK_SECRET = '';
        const whUnconfigured = await fetch(`${baseUrl}/api/payments/webhook`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-razorpay-signature': 'any-sig'
            },
            body: mismatchBody
        });
        assert.equal(whUnconfigured.status, 503);
        const whUnconfiguredData = await whUnconfigured.json();
        assert.equal(whUnconfiguredData.code, 'WEBHOOK_NOT_CONFIGURED');
    });
});
