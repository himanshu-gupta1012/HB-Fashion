import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Order from '../src/models/Order.js';
import Product from '../src/models/Product.js';
import { seedProducts } from '../src/seed/seedProducts.js';
import { PRODUCT_CATALOG } from '../src/data/productCatalog.js';
import { INDIAN_STATES_CITIES as backendLocations } from '../src/data/indianLocations.js';
import { clearPincodeCache, verifyIndianPincode } from '../src/services/pincodeService.js';
import frontendProducts from '../../frontend/src/data/products.js';
import { INDIAN_STATES_CITIES as frontendLocations } from '../../frontend/src/data/indianLocations.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(/\/([^/?]+)(\?.*)?$/, '/hb-fashion-orders-test$2');
const originalJwtSecret = process.env.JWT_SECRET;
const originalFetch = globalThis.fetch;

let server;
let baseUrl;

const requestJson = async (method, path, body, token) => {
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
        name,
        email,
        phone: '9876543210',
        password: 'Password123!'
    });
    const loginRes = await requestJson('POST', '/api/auth/login', {
        email,
        password: 'Password123!'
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

describe('Order Management System (OMS) Phase 1 API', () => {
    before(async () => {
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-hb-fashion-oms-tests';

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await User.syncIndexes();
        await Order.syncIndexes();
        await Product.syncIndexes();

        await new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        globalThis.fetch = originalFetch;
        clearPincodeCache();
        await Order.deleteMany({});
        await User.deleteMany({});
        await Product.deleteMany({});
        await seedProducts();
    });

    after(async () => {
        globalThis.fetch = originalFetch;
        clearPincodeCache();
        await Order.deleteMany({});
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

    it('keeps backend productCatalog synchronized with frontend products data', () => {
        assert.equal(PRODUCT_CATALOG.length, frontendProducts.length);

        const catalogMap = new Map(PRODUCT_CATALOG.map((p) => [p.id, p]));
        assert.equal(catalogMap.size, PRODUCT_CATALOG.length);

        for (const fp of frontendProducts) {
            const bp = catalogMap.get(fp.id);
            assert.ok(bp, `Missing product ID ${fp.id} in backend productCatalog`);
            assert.equal(bp.name, fp.name);
            assert.equal(bp.category, fp.category);
            assert.equal(bp.price, fp.price);
            assert.equal(bp.image, fp.image);
        }
    });

    it('blocks unauthenticated requests to order endpoints with 401', async () => {
        const createRes = await requestJson('POST', '/api/orders', {
            items: [{ productId: 1, quantity: 1 }],
            shippingAddress: validShippingAddress
        });
        assert.equal(createRes.status, 401);
        assert.equal(createRes.data.success, false);

        const listRes = await requestJson('GET', '/api/orders/my');
        assert.equal(listRes.status, 401);

        const badTokenRes = await requestJson('GET', '/api/orders/my', undefined, 'invalid.jwt.token');
        assert.equal(badTokenRes.status, 401);
    });

    it('rejects empty orders, invalid quantities, unknown products, and unsupported payment methods', async () => {
        const { token } = await createUserAndLogin('validation@example.com');

        const emptyRes = await requestJson(
            'POST',
            '/api/orders',
            { items: [], shippingAddress: validShippingAddress },
            token
        );
        assert.equal(emptyRes.status, 400);

        const zeroQtyRes = await requestJson(
            'POST',
            '/api/orders',
            { items: [{ productId: 1, quantity: 0 }], shippingAddress: validShippingAddress },
            token
        );
        assert.equal(zeroQtyRes.status, 400);

        const floatQtyRes = await requestJson(
            'POST',
            '/api/orders',
            { items: [{ productId: 1, quantity: 1.5 }], shippingAddress: validShippingAddress },
            token
        );
        assert.equal(floatQtyRes.status, 400);

        const unknownProductRes = await requestJson(
            'POST',
            '/api/orders',
            { items: [{ productId: 999999, quantity: 1 }], shippingAddress: validShippingAddress },
            token
        );
        assert.equal(unknownProductRes.status, 400);

        const badPaymentRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress,
                paymentMethod: 'CARD'
            },
            token
        );
        assert.equal(badPaymentRes.status, 400);

        const badPincodeRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: { ...validShippingAddress, pincode: '12AB' }
            },
            token
        );
        assert.equal(badPincodeRes.status, 400);
    });

    it('validates Indian PIN codes strictly on the backend and prevents invalid DB writes', async () => {
        const { token } = await createUserAndLogin('pincode@example.com');

        const invalidPincodes = [
            { label: '5-digit pincode', value: '22600' },
            { label: '7-digit pincode', value: '2260011' },
            { label: 'pincode starting with 0', value: '012345' },
            { label: 'non-numeric pincode', value: '22600A' },
            { label: 'numeric type instead of string', value: 226001 },
            { label: 'unassigned 6-digit pincode 999999', value: '999999' }
        ];

        for (const testCase of invalidPincodes) {
            const res = await requestJson(
                'POST',
                '/api/orders',
                {
                    items: [{ productId: 1, quantity: 1 }],
                    shippingAddress: { ...validShippingAddress, pincode: testCase.value }
                },
                token
            );
            assert.equal(res.status, 400, `Expected 400 for ${testCase.label}`);
            assert.equal(res.data.success, false);
            assert.match(res.data.message, /PIN code/i);
        }

        const countAfterInvalid = await Order.countDocuments({});
        assert.equal(countAfterInvalid, 0);

        const validRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(validRes.status, 201);
        assert.equal(validRes.data.success, true);
        assert.equal(validRes.data.order.shippingAddress.pincode, '226001');
        assert.equal(validRes.data.order.shippingAddress.city, 'Lucknow');
        assert.equal(validRes.data.order.shippingAddress.state, 'Uttar Pradesh');

        const countAfterValid = await Order.countDocuments({});
        assert.equal(countAfterValid, 1);
    });

    it('keeps backend indianLocations synchronized with frontend indianLocations (36 States/UTs)', () => {
        const backendStates = Object.keys(backendLocations);
        const frontendStates = Object.keys(frontendLocations);
        assert.equal(backendStates.length, 36);
        assert.deepEqual(backendStates, frontendStates);

        for (const stateName of backendStates) {
            assert.deepEqual(backendLocations[stateName], frontendLocations[stateName]);
        }
    });

    it('verifies city and state against canonical directory and India Post PIN code directory', async () => {
        const { token } = await createUserAndLogin('citystate@example.com');

        // Missing state must fail with 400
        const missingStateRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    fullName: 'Test User',
                    email: 'test@example.com',
                    phone: '9876543210',
                    address: '10 Hazratganj',
                    city: 'Lucknow',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(missingStateRes.status, 400);

        // Arbitrary state or arbitrary city must fail with 400 even before PIN lookup
        const arbitraryStateRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'ArbitraryState',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(arbitraryStateRes.status, 400);

        const arbitraryCityRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'ArbitraryTown',
                    state: 'Uttar Pradesh',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(arbitraryCityRes.status, 400);

        // Lucknow, Uttar Pradesh with Azamgarh PIN 276001 must be rejected with 400
        const mismatched276001Res = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '276001'
                }
            },
            token
        );
        assert.equal(mismatched276001Res.status, 400);
        assert.equal(mismatched276001Res.data.success, false);
        assert.match(mismatched276001Res.data.message, /does not match PIN code 276001/i);

        // Lucknow, Uttar Pradesh with Delhi PIN 110001 must fail with 400
        const mismatchedBothRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '110001'
                }
            },
            token
        );
        assert.equal(mismatchedBothRes.status, 400);
        assert.equal(mismatchedBothRes.data.success, false);
        assert.match(mismatchedBothRes.data.message, /does not match PIN code 110001/i);

        // Matching state, wrong city for 226001
        const mismatchedCityRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Kanpur Nagar',
                    state: 'Uttar Pradesh',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(mismatchedCityRes.status, 400);
        assert.match(mismatchedCityRes.data.message, /city/i);

        // Cross-state city (Lucknow is in UP, not Delhi) must be rejected with 400
        const mismatchedStateRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Delhi',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(mismatchedStateRes.status, 400);

        assert.equal(await Order.countDocuments({}), 0);

        // Case differences & extra spaces normalize to canonical names and succeed
        const normalizedMatchRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: '  lUcKnOw  ',
                    state: '  uttar   PRADESH  ',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(normalizedMatchRes.status, 201);
        assert.equal(normalizedMatchRes.data.order.shippingAddress.city, 'Lucknow');
        assert.equal(normalizedMatchRes.data.order.shippingAddress.state, 'Uttar Pradesh');

        // Matching Azamgarh, Uttar Pradesh, 276001 succeeds
        const azamgarhRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Azamgarh',
                    state: 'Uttar Pradesh',
                    pincode: '276001'
                }
            },
            token
        );
        assert.equal(azamgarhRes.status, 201);

        // Multi-post-office PIN code 400001 (contains Mumbai and Raigarh(MH) post offices)
        const multiOfficeRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Mumbai',
                    state: 'Maharashtra',
                    pincode: '400001'
                }
            },
            token
        );
        assert.equal(multiOfficeRes.status, 201);

        assert.equal(await Order.countDocuments({}), 3);
    });

    it('fails closed with 503 when the PIN code directory times out or is unavailable', async () => {
        const { token } = await createUserAndLogin('outage@example.com');

        // Timeout simulation via verifyIndianPincode unit check
        const timeoutResult = await verifyIndianPincode('226001', {
            timeoutMs: 15,
            fetchImpl: (_url, init) =>
                new Promise((_, reject) => {
                    init.signal.addEventListener('abort', () => {
                        const err = new Error('The operation was aborted');
                        err.name = 'AbortError';
                        reject(err);
                    });
                })
        });
        assert.equal(timeoutResult.valid, false);
        assert.equal(timeoutResult.status, 503);

        // Upstream 503 / unavailable simulation on POST /api/orders
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response('Service Unavailable', { status: 503 });
            }
            return originalFetch(url, options);
        };

        const orderRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '226001'
                }
            },
            token
        );
        assert.equal(orderRes.status, 503);
        assert.equal(orderRes.data.success, false);
        assert.match(orderRes.data.message, /Unable to verify PIN code/i);

        const countAfterOutage = await Order.countDocuments({});
        assert.equal(countAfterOutage, 0);
    });

    it('creates a COD order and recalculates prices and totals strictly on the backend', async () => {
        const { token, user } = await createUserAndLogin('buyer@example.com', 'Buyer One');

        // Product 1 price = 799, Product 201 price = 1499
        // Tampered prices/totals/statuses sent by client must be ignored
        const res = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 1, quantity: 2, selectedSize: 'M', price: 1, unitPrice: 1 },
                    { productId: 201, quantity: 1, selectedSize: 'L', price: 5 }
                ],
                shippingAddress: validShippingAddress,
                paymentMethod: 'COD',
                subtotal: 7,
                shippingCharge: 0,
                totalAmount: 7,
                orderStatus: 'delivered',
                paymentStatus: 'paid'
            },
            token
        );

        assert.equal(res.status, 201);
        assert.equal(res.data.success, true);

        const order = res.data.order;
        assert.ok(order.id);
        assert.match(order.orderNumber, /^HB-\d{8}-[A-F0-9]{6}$/);
        assert.equal(order.paymentMethod, 'COD');
        assert.equal(order.paymentStatus, 'pending');
        assert.equal(order.orderStatus, 'placed');
        assert.equal(order.items.length, 2);

        assert.equal(order.items[0].unitPrice, 799);
        assert.equal(order.items[0].lineTotal, 1598);
        assert.equal(order.items[0].selectedSize, 'M');

        assert.equal(order.items[1].unitPrice, 1499);
        assert.equal(order.items[1].lineTotal, 1499);
        assert.equal(order.items[1].selectedSize, 'L');

        assert.equal(order.subtotal, 3097);
        assert.equal(order.shippingCharge, 0);
        assert.equal(order.totalAmount, 3097);

        const dbOrder = await Order.findById(order.id);
        assert.ok(dbOrder);
        assert.equal(dbOrder.user.toString(), String(user.id));
    });

    it('isolates orders so users can only fetch their own orders', async () => {
        const userA = await createUserAndLogin('usera@example.com', 'User A');
        const userB = await createUserAndLogin('userb@example.com', 'User B');

        const orderARes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 101, quantity: 1 }],
                shippingAddress: validShippingAddress
            },
            userA.token
        );
        assert.equal(orderARes.status, 201);
        const orderAId = orderARes.data.order.id;

        const orderBRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 301, quantity: 2 }],
                shippingAddress: { ...validShippingAddress, fullName: 'User B', email: 'userb@example.com' }
            },
            userB.token
        );
        assert.equal(orderBRes.status, 201);
        const orderBId = orderBRes.data.order.id;

        const listARes = await requestJson('GET', '/api/orders/my', undefined, userA.token);
        assert.equal(listARes.status, 200);
        assert.equal(listARes.data.orders.length, 1);
        assert.equal(listARes.data.orders[0].id, orderAId);

        const listBRes = await requestJson('GET', '/api/orders/my', undefined, userB.token);
        assert.equal(listBRes.status, 200);
        assert.equal(listBRes.data.orders.length, 1);
        assert.equal(listBRes.data.orders[0].id, orderBId);

        // User B must be blocked from accessing User A's order
        const forbiddenRes = await requestJson('GET', `/api/orders/${orderAId}`, undefined, userB.token);
        assert.equal(forbiddenRes.status, 403);
        assert.equal(forbiddenRes.data.success, false);

        // User A can access their own order
        const ownOrderRes = await requestJson('GET', `/api/orders/${orderAId}`, undefined, userA.token);
        assert.equal(ownOrderRes.status, 200);
        assert.equal(ownOrderRes.data.order.id, orderAId);

        // Invalid & missing order IDs
        const invalidIdRes = await requestJson('GET', '/api/orders/not-an-object-id', undefined, userA.token);
        assert.equal(invalidIdRes.status, 400);

        const missingId = new mongoose.Types.ObjectId().toString();
        const notFoundRes = await requestJson('GET', `/api/orders/${missingId}`, undefined, userA.token);
        assert.equal(notFoundRes.status, 404);
    });

    it('deducts product stock in MongoDB after a successful order', async () => {
        const { token } = await createUserAndLogin('stockdeduct@example.com');

        const res = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 1, quantity: 3, selectedSize: 'M' },
                    { productId: 201, quantity: 2, selectedSize: 'S' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(res.status, 201);
        assert.equal(res.data.success, true);

        const p1 = await Product.findOne({ productId: 1 });
        const p201 = await Product.findOne({ productId: 201 });
        assert.equal(p1.stock, 22);
        assert.equal(p201.stock, 23);
    });

    it('rejects orders with 409 Conflict when stock is insufficient or zero', async () => {
        const { token } = await createUserAndLogin('insufficient@example.com');

        await Product.updateOne({ productId: 1 }, { $set: { stock: 2 } });
        const lowRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 4, selectedSize: 'L' }],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(lowRes.status, 409);
        assert.equal(lowRes.data.success, false);
        assert.equal(lowRes.data.code, 'INSUFFICIENT_STOCK');
        assert.deepEqual(lowRes.data.stockError, {
            productId: 1,
            name: 'Classic Cotton T-Shirt',
            requestedQuantity: 4,
            availableQuantity: 2,
            reason: 'INSUFFICIENT_STOCK'
        });
        assert.equal((await Product.findOne({ productId: 1 })).stock, 2);
        assert.equal(await Order.countDocuments({}), 0);

        await Product.updateOne({ productId: 1 }, { $set: { stock: 0 } });
        const zeroRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 1 }],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(zeroRes.status, 409);
        assert.equal(zeroRes.data.code, 'INSUFFICIENT_STOCK');
        assert.equal(zeroRes.data.stockError.reason, 'OUT_OF_STOCK');
        assert.equal(zeroRes.data.stockError.availableQuantity, 0);
        assert.equal(await Order.countDocuments({}), 0);
    });

    it('rejects orders with 409 Conflict when a product is inactive', async () => {
        const { token } = await createUserAndLogin('inactive@example.com');

        await Product.updateOne({ productId: 101 }, { $set: { isActive: false, stock: 15 } });

        const res = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 101, quantity: 1, selectedSize: 'M' }],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(res.status, 409);
        assert.equal(res.data.success, false);
        assert.equal(res.data.code, 'PRODUCT_UNAVAILABLE');
        assert.deepEqual(res.data.stockError, {
            productId: 101,
            name: 'Classic Cotton T-Shirt',
            requestedQuantity: 1,
            availableQuantity: 0,
            reason: 'PRODUCT_UNAVAILABLE'
        });
        assert.equal((await Product.findOne({ productId: 101 })).stock, 15);
        assert.equal(await Order.countDocuments({}), 0);
    });

    it('aggregates requested quantities across multiple sizes of the same product', async () => {
        const { token } = await createUserAndLogin('multisize@example.com');

        await Product.updateOne({ productId: 101 }, { $set: { stock: 5 } });

        const overRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 101, quantity: 3, selectedSize: 'M' },
                    { productId: 101, quantity: 3, selectedSize: 'L' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(overRes.status, 409);
        assert.equal(overRes.data.code, 'INSUFFICIENT_STOCK');
        assert.equal(overRes.data.stockError.productId, 101);
        assert.equal(overRes.data.stockError.requestedQuantity, 6);
        assert.equal(overRes.data.stockError.availableQuantity, 5);
        assert.equal((await Product.findOne({ productId: 101 })).stock, 5);
        assert.equal(await Order.countDocuments({}), 0);

        const exactRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 101, quantity: 2, selectedSize: 'M' },
                    { productId: 101, quantity: 3, selectedSize: 'L' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(exactRes.status, 201);
        assert.equal(exactRes.data.order.items.length, 2);
        assert.equal((await Product.findOne({ productId: 101 })).stock, 0);
    });

    it('does not deduct stock when PIN or address validation fails', async () => {
        const { token } = await createUserAndLogin('pinfailstock@example.com');
        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });

        const mismatchedPinRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 4 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '276001'
                }
            },
            token
        );

        assert.equal(mismatchedPinRes.status, 400);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
        assert.equal(await Order.countDocuments({}), 0);

        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response('Service Unavailable', { status: 503 });
            }
            return originalFetch(url, options);
        };

        const outageRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 4 }],
                shippingAddress: {
                    ...validShippingAddress,
                    city: 'Lucknow',
                    state: 'Uttar Pradesh',
                    pincode: '226001'
                }
            },
            token
        );

        assert.equal(outageRes.status, 503);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
        assert.equal(await Order.countDocuments({}), 0);
    });

    it('restores earlier stock deductions if a later product in a multi-product order fails', async () => {
        const { token } = await createUserAndLogin('rollbackmulti@example.com');

        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });
        await Product.updateOne({ productId: 201 }, { $set: { stock: 2 } });

        // Send [201, 1] and [1, 201]; deterministic sorted processing deducts 1 first then fails on 201
        const res = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 201, quantity: 5, selectedSize: 'M' },
                    { productId: 1, quantity: 4, selectedSize: 'L' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );

        assert.equal(res.status, 409);
        assert.equal(res.data.code, 'INSUFFICIENT_STOCK');
        assert.equal(res.data.stockError.productId, 201);
        assert.equal(res.data.stockError.requestedQuantity, 5);
        assert.equal(res.data.stockError.availableQuantity, 2);

        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
        assert.equal((await Product.findOne({ productId: 201 })).stock, 2);
        assert.equal(await Order.countDocuments({}), 0);
    });

    it('restores deducted stock and hides internal DB errors if Order.create fails', async () => {
        const { token } = await createUserAndLogin('ordercreatefail@example.com');

        await Product.updateOne({ productId: 1 }, { $set: { stock: 12 } });
        await Product.updateOne({ productId: 201 }, { $set: { stock: 8 } });

        const originalOrderCreate = Order.create.bind(Order);
        Order.create = async () => {
            throw new Error('E11000 duplicate key error collection: internal-secret-msg');
        };

        try {
            const res = await requestJson(
                'POST',
                '/api/orders',
                {
                    items: [
                        { productId: 1, quantity: 3 },
                        { productId: 201, quantity: 2 }
                    ],
                    shippingAddress: validShippingAddress
                },
                token
            );

            assert.equal(res.status, 500);
            assert.equal(res.data.success, false);
            assert.doesNotMatch(res.data.message, /E11000|internal-secret-msg/i);
        } finally {
            Order.create = originalOrderCreate;
        }

        assert.equal((await Product.findOne({ productId: 1 })).stock, 12);
        assert.equal((await Product.findOne({ productId: 201 })).stock, 8);
        assert.equal(await Order.countDocuments({}), 0);
    });

    it('prevents overselling during concurrent orders for the same product', async () => {
        // Stub external India Post API so concurrent requests hit MongoDB simultaneously without HTTP rate-limit jitter
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [
                                {
                                    Name: 'Indiranagar',
                                    District: 'Bengaluru',
                                    State: 'Karnataka'
                                }
                            ]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const users = await Promise.all([
            createUserAndLogin('concurrent1@example.com', 'C1'),
            createUserAndLogin('concurrent2@example.com', 'C2'),
            createUserAndLogin('concurrent3@example.com', 'C3'),
            createUserAndLogin('concurrent4@example.com', 'C4'),
            createUserAndLogin('concurrent5@example.com', 'C5')
        ]);

        // Scenario A: 5 simultaneous orders of qty 1 when stock is 3 -> 3 succeed, 2 get 409, stock ends at 0
        await Product.updateOne({ productId: 1 }, { $set: { stock: 3 } });

        const scenarioAResults = await Promise.all(
            users.map((u) =>
                requestJson(
                    'POST',
                    '/api/orders',
                    {
                        items: [{ productId: 1, quantity: 1, selectedSize: 'M' }],
                        shippingAddress: validShippingAddress
                    },
                    u.token
                )
            )
        );

        const createdA = scenarioAResults.filter((r) => r.status === 201);
        const conflictsA = scenarioAResults.filter((r) => r.status === 409);
        assert.equal(createdA.length, 3);
        assert.equal(conflictsA.length, 2);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 0);
        assert.equal(await Order.countDocuments({}), 3);

        // Scenario B: 2 simultaneous orders of qty 2 when stock is 3 -> 1 succeeds, 1 gets 409, stock ends at 1
        await Product.updateOne({ productId: 201 }, { $set: { stock: 3 } });

        const scenarioBResults = await Promise.all([
            requestJson(
                'POST',
                '/api/orders',
                {
                    items: [{ productId: 201, quantity: 2, selectedSize: 'S' }],
                    shippingAddress: validShippingAddress
                },
                users[0].token
            ),
            requestJson(
                'POST',
                '/api/orders',
                {
                    items: [{ productId: 201, quantity: 2, selectedSize: 'L' }],
                    shippingAddress: validShippingAddress
                },
                users[1].token
            )
        ]);

        const createdB = scenarioBResults.filter((r) => r.status === 201);
        const conflictsB = scenarioBResults.filter((r) => r.status === 409);
        assert.equal(createdB.length, 1);
        assert.equal(conflictsB.length, 1);
        assert.equal((await Product.findOne({ productId: 201 })).stock, 1);
        assert.equal(await Order.countDocuments({}), 4);
    });

    it('cancels placed and confirmed orders and restores product stock', async () => {
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [{ Name: 'Indiranagar', District: 'Bengaluru', State: 'Karnataka' }]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const { token } = await createUserAndLogin('cancelok@example.com');
        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });
        await Product.updateOne({ productId: 201 }, { $set: { stock: 8 } });

        const createRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 1, quantity: 3, selectedSize: 'M' },
                    { productId: 201, quantity: 2, selectedSize: 'L' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );
        assert.equal(createRes.status, 201);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 7);
        assert.equal((await Product.findOne({ productId: 201 })).stock, 6);

        const orderId = createRes.data.order.id;
        const cancelRes = await requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token);
        assert.equal(cancelRes.status, 200);
        assert.equal(cancelRes.data.success, true);
        assert.equal(cancelRes.data.order.orderStatus, 'cancelled');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
        assert.equal((await Product.findOne({ productId: 201 })).stock, 8);

        // Confirmed orders are also cancellable
        const confirmedCreateRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 4 }],
                shippingAddress: validShippingAddress
            },
            token
        );
        assert.equal(confirmedCreateRes.status, 201);
        const confirmedId = confirmedCreateRes.data.order.id;
        await Order.updateOne({ _id: confirmedId }, { $set: { orderStatus: 'confirmed' } });
        assert.equal((await Product.findOne({ productId: 1 })).stock, 6);

        const cancelConfirmedRes = await requestJson(
            'PATCH',
            `/api/orders/${confirmedId}/cancel`,
            undefined,
            token
        );
        assert.equal(cancelConfirmedRes.status, 200);
        assert.equal(cancelConfirmedRes.data.order.orderStatus, 'cancelled');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
    });

    it('restricts cancellation to the order owner and handles unknown/invalid order IDs', async () => {
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [{ Name: 'Indiranagar', District: 'Bengaluru', State: 'Karnataka' }]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const owner = await createUserAndLogin('cancelowner@example.com', 'Owner');
        const other = await createUserAndLogin('cancelother@example.com', 'Other');

        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });
        const createRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 2 }],
                shippingAddress: validShippingAddress
            },
            owner.token
        );
        const orderId = createRes.data.order.id;
        assert.equal((await Product.findOne({ productId: 1 })).stock, 8);

        const unauthRes = await requestJson('PATCH', `/api/orders/${orderId}/cancel`);
        assert.equal(unauthRes.status, 401);

        const forbiddenRes = await requestJson(
            'PATCH',
            `/api/orders/${orderId}/cancel`,
            undefined,
            other.token
        );
        assert.equal(forbiddenRes.status, 403);
        assert.equal(forbiddenRes.data.success, false);
        assert.equal((await Order.findById(orderId)).orderStatus, 'placed');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 8);

        const invalidIdRes = await requestJson(
            'PATCH',
            '/api/orders/not-a-valid-id/cancel',
            undefined,
            owner.token
        );
        assert.equal(invalidIdRes.status, 400);

        const missingId = new mongoose.Types.ObjectId().toString();
        const notFoundRes = await requestJson(
            'PATCH',
            `/api/orders/${missingId}/cancel`,
            undefined,
            owner.token
        );
        assert.equal(notFoundRes.status, 404);
    });

    it('rejects cancellation for shipped, delivered, or already cancelled orders without changing stock', async () => {
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [{ Name: 'Indiranagar', District: 'Bengaluru', State: 'Karnataka' }]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const { token } = await createUserAndLogin('noncancellable@example.com');
        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });

        const createRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 3 }],
                shippingAddress: validShippingAddress
            },
            token
        );
        const orderId = createRes.data.order.id;
        assert.equal((await Product.findOne({ productId: 1 })).stock, 7);

        await Order.updateOne({ _id: orderId }, { $set: { orderStatus: 'shipped' } });
        const shippedRes = await requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token);
        assert.equal(shippedRes.status, 409);
        assert.equal(shippedRes.data.code, 'ORDER_NOT_CANCELLABLE');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 7);

        await Order.updateOne({ _id: orderId }, { $set: { orderStatus: 'delivered' } });
        const deliveredRes = await requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token);
        assert.equal(deliveredRes.status, 409);
        assert.equal(deliveredRes.data.code, 'ORDER_NOT_CANCELLABLE');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 7);

        await Order.updateOne({ _id: orderId }, { $set: { orderStatus: 'placed' } });
        const firstCancel = await requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token);
        assert.equal(firstCancel.status, 200);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);

        const secondCancel = await requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token);
        assert.equal(secondCancel.status, 409);
        assert.equal(secondCancel.data.code, 'ORDER_ALREADY_CANCELLED');
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
    });

    it('restores stock only once when two cancellation requests run concurrently', async () => {
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [{ Name: 'Indiranagar', District: 'Bengaluru', State: 'Karnataka' }]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const { token } = await createUserAndLogin('concurrentcancel@example.com');
        await Product.updateOne({ productId: 1 }, { $set: { stock: 10 } });

        const createRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [{ productId: 1, quantity: 4 }],
                shippingAddress: validShippingAddress
            },
            token
        );
        const orderId = createRes.data.order.id;
        assert.equal((await Product.findOne({ productId: 1 })).stock, 6);

        const [res1, res2] = await Promise.all([
            requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token),
            requestJson('PATCH', `/api/orders/${orderId}/cancel`, undefined, token)
        ]);

        const statuses = [res1.status, res2.status].sort((a, b) => a - b);
        assert.deepEqual(statuses, [200, 409]);
        assert.equal((await Product.findOne({ productId: 1 })).stock, 10);
        assert.equal((await Order.findById(orderId)).orderStatus, 'cancelled');
    });

    it('aggregates stock restoration across multiple sizes of the same product', async () => {
        globalThis.fetch = async (url, options) => {
            if (String(url).startsWith('https://api.postalpincode.in/')) {
                return new Response(
                    JSON.stringify([
                        {
                            Status: 'Success',
                            PostOffice: [{ Name: 'Indiranagar', District: 'Bengaluru', State: 'Karnataka' }]
                        }
                    ]),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return originalFetch(url, options);
        };

        const { token } = await createUserAndLogin('multisizerestore@example.com');
        await Product.updateOne({ productId: 101 }, { $set: { stock: 9 } });

        const createRes = await requestJson(
            'POST',
            '/api/orders',
            {
                items: [
                    { productId: 101, quantity: 2, selectedSize: 'M' },
                    { productId: 101, quantity: 3, selectedSize: 'L' }
                ],
                shippingAddress: validShippingAddress
            },
            token
        );
        assert.equal(createRes.status, 201);
        assert.equal((await Product.findOne({ productId: 101 })).stock, 4);

        const cancelRes = await requestJson(
            'PATCH',
            `/api/orders/${createRes.data.order.id}/cancel`,
            undefined,
            token
        );
        assert.equal(cancelRes.status, 200);
        assert.equal((await Product.findOne({ productId: 101 })).stock, 9);
    });
});
