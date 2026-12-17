import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import Order from '../src/models/Order.js';
import Product from '../src/models/Product.js';
import { seedProducts } from '../src/seed/seedProducts.js';
import { clearPincodeCache } from '../src/services/pincodeService.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(
    /\/([^/?]+)(\?.*)?$/,
    '/hb-fashion-addresses-test$2'
);
const originalJwtSecret = process.env.JWT_SECRET;
const originalFetch = globalThis.fetch;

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
            if (pincode === '226001') {
                return new Response(
                    JSON.stringify({
                        state: 'UTTAR PRADESH',
                        district: 'LUCKNOW',
                        offices: [
                            {
                                officeName: 'Lucknow GPO',
                                stateName: 'UTTAR PRADESH',
                                districtName: 'LUCKNOW'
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
    const signupRes = await requestJson('POST', '/api/auth/signup', {
        body: {
            name,
            email,
            phone: '9876543210',
            password: 'Password123!'
        }
    });
    assert.equal(signupRes.status, 201);

    const loginRes = await requestJson('POST', '/api/auth/login', {
        body: { email, password: 'Password123!' }
    });
    assert.equal(loginRes.status, 200);

    return {
        token: loginRes.data.token,
        user: loginRes.data.user
    };
};

const validBengaluruAddress = {
    fullName: 'Aarav Mehta',
    phone: '9876543210',
    addressLine: '42 MG Road, Indiranagar',
    landmark: 'Near Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038',
    addressType: 'Home',
    isDefault: false
};

const validLucknowAddress = {
    fullName: 'Diya Verma',
    phone: '9123456789',
    addressLine: '18 Hazratganj Main Road',
    landmark: 'Opposite Central Bank',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '226001',
    addressType: 'Work',
    isDefault: false
};

describe('Saved Addresses Management API (/api/addresses)', () => {
    before(async () => {
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-addresses-tests';

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await User.syncIndexes();
        await Order.syncIndexes();
        await Product.syncIndexes();

        const appInstance = createApp({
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
        await Order.deleteMany({});
        await User.deleteMany({});
        await Product.deleteMany({});
        stubPostalDirectory();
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

    it('blocks unauthenticated requests across all /api/addresses endpoints with 401', async () => {
        const fakeId = new mongoose.Types.ObjectId().toString();
        assert.equal((await requestJson('GET', '/api/addresses')).status, 401);
        assert.equal(
            (await requestJson('POST', '/api/addresses', { body: validBengaluruAddress })).status,
            401
        );
        assert.equal(
            (await requestJson('PATCH', `/api/addresses/${fakeId}`, { body: { landmark: 'X' } }))
                .status,
            401
        );
        assert.equal((await requestJson('DELETE', `/api/addresses/${fakeId}`)).status, 401);
        assert.equal((await requestJson('PATCH', `/api/addresses/${fakeId}/default`)).status, 401);
    });

    it('creates addresses, sets the first address default automatically, and enforces single default', async () => {
        const { token } = await createUserAndLogin('addr.owner@example.com');

        const firstRes = await requestJson('POST', '/api/addresses', {
            token,
            body: validBengaluruAddress
        });
        assert.equal(firstRes.status, 201);
        assert.equal(firstRes.data.success, true);
        assert.equal(firstRes.data.address.isDefault, true);
        assert.equal(firstRes.data.address.addressType, 'Home');

        const secondRes = await requestJson('POST', '/api/addresses', {
            token,
            body: validLucknowAddress
        });
        assert.equal(secondRes.status, 201);
        assert.equal(secondRes.data.address.isDefault, false);

        const thirdRes = await requestJson('POST', '/api/addresses', {
            token,
            body: {
                ...validBengaluruAddress,
                fullName: 'Aarav Office',
                addressType: 'Other',
                isDefault: true
            }
        });
        assert.equal(thirdRes.status, 201);
        assert.equal(thirdRes.data.address.isDefault, true);
        assert.equal(thirdRes.data.address.addressType, 'Other');

        const defaults = thirdRes.data.addresses.filter((a) => a.isDefault);
        assert.equal(defaults.length, 1);
        assert.equal(defaults[0].id, thirdRes.data.address.id);

        // /api/auth/me does not leak addresses array
        const meRes = await requestJson('GET', '/api/auth/me', { token });
        assert.equal(meRes.status, 200);
        assert.equal('addresses' in meRes.data.user, false);
    });

    it('lists only the logged-in user addresses and blocks cross-user update, delete, and set-default', async () => {
        const userA = await createUserAndLogin('usera.addr@example.com', 'User A');
        const userB = await createUserAndLogin('userb.addr@example.com', 'User B');

        const createARes = await requestJson('POST', '/api/addresses', {
            token: userA.token,
            body: validBengaluruAddress
        });
        const addrAId = createARes.data.address.id;

        await requestJson('POST', '/api/addresses', {
            token: userB.token,
            body: validLucknowAddress
        });

        const listB = await requestJson('GET', '/api/addresses', { token: userB.token });
        assert.equal(listB.status, 200);
        assert.equal(listB.data.addresses.length, 1);
        assert.equal(listB.data.addresses[0].fullName, 'Diya Verma');

        const crossUpdate = await requestJson('PATCH', `/api/addresses/${addrAId}`, {
            token: userB.token,
            body: { fullName: 'Hijacked' }
        });
        assert.equal(crossUpdate.status, 404);

        const crossDelete = await requestJson('DELETE', `/api/addresses/${addrAId}`, {
            token: userB.token
        });
        assert.equal(crossDelete.status, 404);

        const crossDefault = await requestJson('PATCH', `/api/addresses/${addrAId}/default`, {
            token: userB.token
        });
        assert.equal(crossDefault.status, 404);

        const listA = await requestJson('GET', '/api/addresses', { token: userA.token });
        assert.equal(listA.data.addresses.length, 1);
        assert.equal(listA.data.addresses[0].fullName, 'Aarav Mehta');
    });

    it('updates an owned address, changes default, and reassigns default when default is deleted', async () => {
        const { token } = await createUserAndLogin('crud.addr@example.com');

        const res1 = await requestJson('POST', '/api/addresses', {
            token,
            body: validBengaluruAddress
        });
        const res2 = await requestJson('POST', '/api/addresses', {
            token,
            body: validLucknowAddress
        });

        const id1 = res1.data.address.id;
        const id2 = res2.data.address.id;

        const updateRes = await requestJson('PATCH', `/api/addresses/${id2}`, {
            token,
            body: {
                fullName: 'Diya Updated',
                landmark: 'Near Metro Gate 2',
                addressType: 'Home'
            }
        });
        assert.equal(updateRes.status, 200);
        assert.equal(updateRes.data.address.fullName, 'Diya Updated');
        assert.equal(updateRes.data.address.landmark, 'Near Metro Gate 2');
        assert.equal(updateRes.data.address.addressType, 'Home');

        const setDefaultRes = await requestJson('PATCH', `/api/addresses/${id2}/default`, {
            token
        });
        assert.equal(setDefaultRes.status, 200);
        assert.equal(setDefaultRes.data.address.isDefault, true);
        assert.equal(
            setDefaultRes.data.addresses.find((a) => a.id === id1).isDefault,
            false
        );

        // Delete default address (id2) -> id1 should automatically become default
        const deleteDefaultRes = await requestJson('DELETE', `/api/addresses/${id2}`, {
            token
        });
        assert.equal(deleteDefaultRes.status, 200);
        assert.equal(deleteDefaultRes.data.addresses.length, 1);
        assert.equal(deleteDefaultRes.data.addresses[0].id, id1);
        assert.equal(deleteDefaultRes.data.addresses[0].isDefault, true);
    });

    it('enforces the maximum 10 saved addresses limit per user', async () => {
        const { token } = await createUserAndLogin('limit.addr@example.com');

        for (let i = 0; i < 10; i += 1) {
            const res = await requestJson('POST', '/api/addresses', {
                token,
                body: {
                    ...validBengaluruAddress,
                    fullName: `Address User ${i + 1}`
                }
            });
            assert.equal(res.status, 201);
        }

        const eleventhRes = await requestJson('POST', '/api/addresses', {
            token,
            body: {
                ...validBengaluruAddress,
                fullName: 'Eleventh Address'
            }
        });
        assert.equal(eleventhRes.status, 400);
        assert.equal(eleventhRes.data.code, 'ADDRESS_LIMIT_EXCEEDED');
    });

    it('rejects invalid PIN, city/state mismatches, malformed inputs, unexpected fields, and invalid address IDs', async () => {
        const { token } = await createUserAndLogin('validate.addr@example.com');

        const invalidPayloads = [
            { ...validBengaluruAddress, pincode: '012345' },
            { ...validBengaluruAddress, pincode: '999999' },
            { ...validBengaluruAddress, city: 'Lucknow', state: 'Uttar Pradesh', pincode: '560038' },
            { ...validBengaluruAddress, phone: '123' },
            { ...validBengaluruAddress, fullName: 'A' },
            { ...validBengaluruAddress, addressLine: '123' },
            { ...validBengaluruAddress, addressType: 'InvalidType' },
            { ...validBengaluruAddress, userId: new mongoose.Types.ObjectId().toString() }
        ];

        for (const payload of invalidPayloads) {
            const res = await requestJson('POST', '/api/addresses', { token, body: payload });
            assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}`);
        }

        assert.equal((await requestJson('PATCH', '/api/addresses/not-an-id', { token, body: { landmark: 'X' } })).status, 400);
        assert.equal((await requestJson('DELETE', '/api/addresses/not-an-id', { token })).status, 400);
        assert.equal((await requestJson('PATCH', '/api/addresses/not-an-id/default', { token })).status, 400);
    });

    it('stores an immutable address snapshot in orders when saved address is later edited or deleted', async () => {
        await seedProducts();
        const { token, user } = await createUserAndLogin('snapshot.addr@example.com');

        const createAddrRes = await requestJson('POST', '/api/addresses', {
            token,
            body: validBengaluruAddress
        });
        const addr = createAddrRes.data.address;

        const orderRes = await requestJson('POST', '/api/orders', {
            token,
            body: {
                items: [{ productId: 1, quantity: 1, selectedSize: 'M' }],
                shippingAddress: {
                    fullName: addr.fullName,
                    email: user.email,
                    phone: addr.phone,
                    address: `${addr.addressLine}, ${addr.landmark}`,
                    city: addr.city,
                    state: addr.state,
                    pincode: addr.pincode
                },
                paymentMethod: 'COD'
            }
        });
        assert.equal(orderRes.status, 201);
        const orderId = orderRes.data.order.id;

        // Edit and then delete the saved address
        await requestJson('PATCH', `/api/addresses/${addr.id}`, {
            token,
            body: {
                ...validLucknowAddress,
                fullName: 'Changed Later'
            }
        });
        await requestJson('DELETE', `/api/addresses/${addr.id}`, { token });

        // Order snapshot remains completely unchanged
        const getOrderRes = await requestJson('GET', `/api/orders/${orderId}`, { token });
        assert.equal(getOrderRes.status, 200);
        assert.equal(getOrderRes.data.order.shippingAddress.fullName, 'Aarav Mehta');
        assert.equal(getOrderRes.data.order.shippingAddress.city, 'Bengaluru');
        assert.equal(getOrderRes.data.order.shippingAddress.pincode, '560038');
    });
});
