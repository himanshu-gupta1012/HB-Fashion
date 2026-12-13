import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cancelOrder, createOrder, fetchOrderById } from '../src/utils/orderApi.js';

const originalFetch = globalThis.fetch;

describe('orderApi fetchOrderById', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('rejects missing auth token or empty order ID before calling fetch', async () => {
        await assert.rejects(() => fetchOrderById('', '507f1f77bcf86cd799439011'), {
            message: 'Please log in to view order details.'
        });

        await assert.rejects(() => fetchOrderById('jwt-token', '   '), (err) => {
            assert.equal(err.status, 400);
            assert.equal(err.message, 'Invalid order ID');
            return true;
        });
    });

    it('fetches single order with Bearer token and returns order payload', async () => {
        let capturedUrl = '';
        let capturedHeaders = null;

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedHeaders = init?.headers;
            return new Response(
                JSON.stringify({
                    success: true,
                    order: {
                        id: '507f1f77bcf86cd799439011',
                        orderNumber: 'HB-20261209-ABCDEF'
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const data = await fetchOrderById('my-jwt-token', '507f1f77bcf86cd799439011');
        assert.ok(capturedUrl.endsWith('/api/orders/507f1f77bcf86cd799439011'));
        assert.equal(capturedHeaders.Authorization, 'Bearer my-jwt-token');
        assert.equal(data.order.orderNumber, 'HB-20261209-ABCDEF');
    });

    it('preserves HTTP status codes (401, 403, 404) and normalizes network errors', async () => {
        for (const status of [401, 403, 404]) {
            globalThis.fetch = async () =>
                new Response(JSON.stringify({ success: false, message: `Err ${status}` }), {
                    status,
                    headers: { 'Content-Type': 'application/json' }
                });

            await assert.rejects(() => fetchOrderById('jwt', '507f1f77bcf86cd799439011'), (err) => {
                assert.equal(err.status, status);
                assert.equal(err.message, `Err ${status}`);
                return true;
            });
        }

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => fetchOrderById('jwt', '507f1f77bcf86cd799439011'), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });
});

describe('orderApi cancelOrder', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('rejects missing auth token or empty order ID before calling fetch', async () => {
        await assert.rejects(() => cancelOrder('', '507f1f77bcf86cd799439011'), {
            message: 'Please log in to cancel this order.'
        });

        await assert.rejects(() => cancelOrder('jwt-token', '   '), (err) => {
            assert.equal(err.status, 400);
            assert.equal(err.message, 'Invalid order ID');
            return true;
        });
    });

    it('sends PATCH /api/orders/:id/cancel with Bearer token and returns updated order', async () => {
        let capturedUrl = '';
        let capturedInit = null;

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    message: 'Order cancelled and stock restored successfully.',
                    order: {
                        id: '507f1f77bcf86cd799439011',
                        orderNumber: 'HB-20261209-ABCDEF',
                        orderStatus: 'cancelled'
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const data = await cancelOrder('my-jwt-token', '507f1f77bcf86cd799439011');
        assert.ok(capturedUrl.endsWith('/api/orders/507f1f77bcf86cd799439011/cancel'));
        assert.equal(capturedInit.method, 'PATCH');
        assert.equal(capturedInit.headers.Authorization, 'Bearer my-jwt-token');
        assert.equal(data.order.orderStatus, 'cancelled');
    });

    it('preserves HTTP error statuses and normalizes network errors during cancellation', async () => {
        for (const status of [401, 403, 404, 409]) {
            globalThis.fetch = async () =>
                new Response(JSON.stringify({ success: false, message: `Cancel err ${status}` }), {
                    status,
                    headers: { 'Content-Type': 'application/json' }
                });

            await assert.rejects(() => cancelOrder('jwt', '507f1f77bcf86cd799439011'), (err) => {
                assert.equal(err.status, status);
                assert.equal(err.message, `Cancel err ${status}`);
                return true;
            });
        }

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => cancelOrder('jwt', '507f1f77bcf86cd799439011'), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });
});

describe('orderApi createOrder stock conflict handling', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('preserves status 409, code, and structured stockError on createOrder failure', async () => {
        globalThis.fetch = async () =>
            new Response(
                JSON.stringify({
                    success: false,
                    code: 'INSUFFICIENT_STOCK',
                    message: 'Insufficient stock for "Classic Cotton T-Shirt". Requested 5, only 2 available.',
                    stockError: {
                        productId: 1,
                        name: 'Classic Cotton T-Shirt',
                        requestedQuantity: 5,
                        availableQuantity: 2,
                        reason: 'INSUFFICIENT_STOCK'
                    }
                }),
                { status: 409, headers: { 'Content-Type': 'application/json' } }
            );

        await assert.rejects(
            () => createOrder('jwt', { items: [{ productId: 1, quantity: 5 }] }),
            (err) => {
                assert.equal(err.status, 409);
                assert.equal(err.code, 'INSUFFICIENT_STOCK');
                assert.deepEqual(err.stockError, {
                    productId: 1,
                    name: 'Classic Cotton T-Shirt',
                    requestedQuantity: 5,
                    availableQuantity: 2,
                    reason: 'INSUFFICIENT_STOCK'
                });
                return true;
            }
        );
    });
});
