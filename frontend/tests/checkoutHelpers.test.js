import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    aggregateCheckoutQuantities,
    formatStockConflictDetails,
    submitCheckoutOrder,
    validateCheckoutLiveStock
} from '../src/utils/checkoutHelpers.js';

describe('Checkout live stock validation and conflict handling', () => {
    const sampleAddress = {
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '9876543210',
        address: '42 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038'
    };

    it('permits submission and clears cart only after confirmed 201 order creation when stock is sufficient', async () => {
        const cartItems = [
            { id: 1, name: 'Classic Cotton T-Shirt', price: 799, quantity: 2, selectedSize: 'M' },
            { id: 201, name: 'Elegant Floral Dress', price: 1499, quantity: 1, selectedSize: 'S' }
        ];

        let createCalled = false;
        let cleared = false;
        let syncedStock = null;

        const result = await submitCheckoutOrder({
            cartItems,
            token: 'jwt-token',
            orderPayload: {
                items: [
                    { productId: 1, quantity: 2, selectedSize: 'M' },
                    { productId: 201, quantity: 1, selectedSize: 'S' }
                ],
                shippingAddress: sampleAddress,
                paymentMethod: 'COD'
            },
            fetchProductByIdImpl: async (id) => ({
                product: {
                    id: Number(id),
                    name: Number(id) === 1 ? 'Classic Cotton T-Shirt' : 'Elegant Floral Dress',
                    isActive: true,
                    stock: 10
                }
            }),
            createOrderImpl: async () => {
                createCalled = true;
                return {
                    success: true,
                    order: { id: 'order-123', orderNumber: 'HB-20261213-000001' }
                };
            },
            syncCartStock: (map) => {
                syncedStock = map;
            },
            clearCart: () => {
                cleared = true;
            }
        });

        assert.equal(createCalled, true);
        assert.equal(cleared, true);
        assert.deepEqual(syncedStock, { '1': 10, '201': 10 });
        assert.equal(result.ok, true);
        assert.equal(result.order.id, 'order-123');
    });

    it('prevents order submission and keeps cart intact when live stock is insufficient', async () => {
        const cartItems = [
            { id: 1, name: 'Classic Cotton T-Shirt', price: 799, quantity: 5, selectedSize: 'M' }
        ];

        let createCalled = false;
        let cleared = false;

        const result = await submitCheckoutOrder({
            cartItems,
            token: 'jwt-token',
            orderPayload: {
                items: [{ productId: 1, quantity: 5, selectedSize: 'M' }],
                shippingAddress: sampleAddress,
                paymentMethod: 'COD'
            },
            fetchProductByIdImpl: async () => ({
                product: {
                    id: 1,
                    name: 'Classic Cotton T-Shirt',
                    isActive: true,
                    stock: 2
                }
            }),
            createOrderImpl: async () => {
                createCalled = true;
                return { order: { id: 'should-not-happen' } };
            },
            clearCart: () => {
                cleared = true;
            }
        });

        assert.equal(createCalled, false);
        assert.equal(cleared, false);
        assert.equal(result.ok, false);
        assert.equal(result.stage, 'precheck');
        assert.equal(result.conflictDetails.items.length, 1);
        assert.equal(result.conflictDetails.items[0].name, 'Classic Cotton T-Shirt');
        assert.equal(result.conflictDetails.items[0].requestedQuantity, 5);
        assert.equal(result.conflictDetails.items[0].availableQuantity, 2);
    });

    it('aggregates quantities across multiple sizes of the same product during live validation', async () => {
        const cartItems = [
            { id: 101, name: 'Classic Cotton T-Shirt', price: 799, quantity: 3, selectedSize: 'M' },
            { id: 101, name: 'Classic Cotton T-Shirt', price: 799, quantity: 3, selectedSize: 'L' }
        ];

        const aggregated = aggregateCheckoutQuantities(cartItems);
        assert.equal(aggregated.length, 1);
        assert.equal(aggregated[0].requestedQuantity, 6);

        let fetchCalls = 0;
        const failedCheck = await validateCheckoutLiveStock(cartItems, {
            fetchProductByIdImpl: async () => {
                fetchCalls += 1;
                return {
                    product: {
                        id: 101,
                        name: 'Classic Cotton T-Shirt',
                        isActive: true,
                        stock: 5
                    }
                };
            }
        });

        assert.equal(fetchCalls, 1);
        assert.equal(failedCheck.valid, false);
        assert.equal(failedCheck.conflicts[0].requestedQuantity, 6);
        assert.equal(failedCheck.conflicts[0].availableQuantity, 5);

        const passingCheck = await validateCheckoutLiveStock(cartItems, {
            fetchProductByIdImpl: async () => ({
                product: {
                    id: 101,
                    name: 'Classic Cotton T-Shirt',
                    isActive: true,
                    stock: 6
                }
            })
        });
        assert.equal(passingCheck.valid, true);
    });

    it('rejects inactive or 404 products during live stock validation without clearing cart', async () => {
        const cartItems = [
            { id: 107, name: 'Black Basic T-Shirt', price: 699, quantity: 1, selectedSize: 'M' }
        ];

        let createCalled = false;
        let cleared = false;

        const inactiveResult = await submitCheckoutOrder({
            cartItems,
            token: 'jwt-token',
            orderPayload: { items: [{ productId: 107, quantity: 1 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: {
                    id: 107,
                    name: 'Black Basic T-Shirt',
                    isActive: false,
                    stock: 20
                }
            }),
            createOrderImpl: async () => {
                createCalled = true;
                return {};
            },
            clearCart: () => {
                cleared = true;
            }
        });

        assert.equal(createCalled, false);
        assert.equal(cleared, false);
        assert.equal(inactiveResult.ok, false);
        assert.equal(inactiveResult.conflictDetails.items[0].reason, 'PRODUCT_UNAVAILABLE');

        const notFoundCheck = await validateCheckoutLiveStock(cartItems, {
            fetchProductByIdImpl: async () => {
                const err = new Error('Product not found');
                err.status = 404;
                throw err;
            }
        });

        assert.equal(notFoundCheck.valid, false);
        assert.equal(notFoundCheck.conflicts[0].reason, 'PRODUCT_UNAVAILABLE');
        assert.equal(notFoundCheck.conflicts[0].availableQuantity, 0);
    });

    it('parses backend 409 Conflict stockError details and preserves cart on failure', async () => {
        const cartItems = [
            { id: 1, name: 'Classic Cotton T-Shirt', price: 799, quantity: 4, selectedSize: 'M' }
        ];

        let cleared = false;
        let synced = null;

        const result = await submitCheckoutOrder({
            cartItems,
            token: 'jwt-token',
            orderPayload: { items: [{ productId: 1, quantity: 4 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 4 }
            }),
            createOrderImpl: async () => {
                const err = new Error(
                    'Insufficient stock for "Classic Cotton T-Shirt". Requested 4, only 1 available.'
                );
                err.status = 409;
                err.code = 'INSUFFICIENT_STOCK';
                err.stockError = {
                    productId: 1,
                    name: 'Classic Cotton T-Shirt',
                    requestedQuantity: 4,
                    availableQuantity: 1,
                    reason: 'INSUFFICIENT_STOCK'
                };
                throw err;
            },
            syncCartStock: (map) => {
                synced = map;
            },
            clearCart: () => {
                cleared = true;
            }
        });

        assert.equal(cleared, false);
        assert.equal(result.ok, false);
        assert.equal(result.stage, 'conflict');
        assert.equal(result.status, 409);
        assert.deepEqual(synced, { '1': 1 });
        assert.equal(result.conflictDetails.items[0].name, 'Classic Cotton T-Shirt');
        assert.equal(result.conflictDetails.items[0].requestedQuantity, 4);
        assert.equal(result.conflictDetails.items[0].availableQuantity, 1);

        // Also check cart stays intact on generic 500 error
        let clearedOn500 = false;
        const fail500 = await submitCheckoutOrder({
            cartItems,
            token: 'jwt-token',
            orderPayload: { items: [{ productId: 1, quantity: 4 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 4 }
            }),
            createOrderImpl: async () => {
                const err = new Error('Unable to place order right now.');
                err.status = 500;
                throw err;
            },
            clearCart: () => {
                clearedOn500 = true;
            }
        });

        assert.equal(fail500.ok, false);
        assert.equal(clearedOn500, false);

        const formatted = formatStockConflictDetails({
            productId: 1,
            name: 'Classic Cotton T-Shirt',
            requestedQuantity: 4,
            availableQuantity: 0,
            reason: 'OUT_OF_STOCK'
        });
        assert.match(formatted.items[0].detailText, /Requested: 4, Available: 0/);
    });
});
