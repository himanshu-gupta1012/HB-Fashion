import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    createRazorpayPaymentOrder,
    verifyRazorpayPayment
} from '../src/utils/paymentApi.js';
import {
    submitCheckoutOrder,
    submitRazorpayCheckout
} from '../src/utils/checkoutHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');
const originalFetch = globalThis.fetch;

const sampleAddress = {
    fullName: 'Aarav Mehta',
    email: 'aarav@example.com',
    phone: '9876543210',
    address: '42 MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038'
};

const sampleCart = [
    { id: 1, name: 'Classic Cotton T-Shirt', price: 799, quantity: 2, selectedSize: 'M' }
];

describe('paymentApi Razorpay client helpers', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('rejects missing auth token before calling fetch', async () => {
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(() => createRazorpayPaymentOrder('', {}), { status: 401 });
        await assert.rejects(() => verifyRazorpayPayment('', {}), { status: 401 });
        assert.equal(called, false);
    });

    it('calls POST /api/payments/create-order and POST /api/payments/verify with Bearer token', async () => {
        const calls = [];
        globalThis.fetch = async (url, init) => {
            calls.push({ url: String(url), method: init.method, headers: init.headers });
            return new Response(
                JSON.stringify({
                    success: true,
                    keyId: 'rzp_test_123',
                    razorpayOrderId: 'order_rzp_1',
                    amount: 159800
                }),
                { status: 201, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const created = await createRazorpayPaymentOrder('jwt-tok', {
            items: [{ productId: 1, quantity: 2 }],
            shippingAddress: sampleAddress
        });
        assert.ok(calls[0].url.endsWith('/api/payments/create-order'));
        assert.equal(calls[0].headers.Authorization, 'Bearer jwt-tok');
        assert.equal(created.razorpayOrderId, 'order_rzp_1');

        globalThis.fetch = async (url, init) => {
            calls.push({ url: String(url), method: init.method, headers: init.headers });
            return new Response(
                JSON.stringify({
                    success: true,
                    order: { id: 'ord-1', paymentMethod: 'RAZORPAY', paymentStatus: 'paid' }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const verified = await verifyRazorpayPayment('jwt-tok', {
            razorpay_order_id: 'order_rzp_1',
            razorpay_payment_id: 'pay_rzp_1',
            razorpay_signature: 'sig_123'
        });
        assert.ok(calls[1].url.endsWith('/api/payments/verify'));
        assert.equal(verified.order.paymentStatus, 'paid');
    });
});

describe('submitRazorpayCheckout & COD payment method integration', () => {
    it('completes Razorpay flow and clears cart ONLY after verified backend success', async () => {
        let cleared = false;
        let capturedModalOptions = null;

        const result = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            user: { name: 'Aarav', email: 'aarav@example.com', phone: '9876543210' },
            orderPayload: {
                items: [{ productId: 1, quantity: 2, selectedSize: 'M' }],
                shippingAddress: sampleAddress
            },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: async () => ({
                success: true,
                keyId: 'rzp_test_public',
                razorpayOrderId: 'order_rzp_99',
                amount: 159800,
                currency: 'INR'
            }),
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async (opts) => {
                capturedModalOptions = opts;
                assert.equal(cleared, false);
                return {
                    status: 'authorized',
                    response: {
                        razorpay_order_id: 'order_rzp_99',
                        razorpay_payment_id: 'pay_rzp_99',
                        razorpay_signature: 'sig_99'
                    }
                };
            },
            verifyPaymentImpl: async (tok, payload) => {
                assert.equal(tok, 'jwt-tok');
                assert.equal(payload.razorpay_order_id, 'order_rzp_99');
                assert.equal(cleared, false);
                return {
                    success: true,
                    order: {
                        id: 'ord-99',
                        paymentMethod: 'RAZORPAY',
                        paymentStatus: 'paid',
                        gatewayPaymentId: 'pay_rzp_99'
                    }
                };
            },
            clearCart: () => {
                cleared = true;
            }
        });

        assert.equal(result.ok, true);
        assert.equal(result.order.id, 'ord-99');
        assert.equal(cleared, true);
        assert.equal(capturedModalOptions.key, 'rzp_test_public');
        assert.equal(capturedModalOptions.amount, 159800);
        assert.equal(capturedModalOptions.prefill.email, 'aarav@example.com');
    });

    it('keeps cart intact on Razorpay cancellation, payment failure, script load error, and verification failure', async () => {
        let cleared = false;
        let verifyCalled = false;

        const cancelledRes = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: async () => ({
                keyId: 'rzp_test_public',
                razorpayOrderId: 'order_rzp_1',
                amount: 159800
            }),
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async () => ({
                status: 'cancelled',
                message: 'Payment was cancelled.'
            }),
            verifyPaymentImpl: async () => {
                verifyCalled = true;
                return {};
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(cancelledRes.ok, false);
        assert.equal(cancelledRes.cancelled, true);
        assert.equal(verifyCalled, false);
        assert.equal(cleared, false);

        const failedRes = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: async () => ({
                keyId: 'rzp_test_public',
                razorpayOrderId: 'order_rzp_1',
                amount: 159800
            }),
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async () => ({
                status: 'failed',
                message: 'Payment declined by test bank.'
            }),
            verifyPaymentImpl: async () => {
                verifyCalled = true;
                return {};
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(failedRes.ok, false);
        assert.equal(failedRes.cancelled, false);
        assert.equal(failedRes.stage, 'payment');
        assert.equal(verifyCalled, false);
        assert.equal(cleared, false);

        const scriptFailRes = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: async () => ({
                keyId: 'rzp_test_public',
                razorpayOrderId: 'order_rzp_1',
                amount: 159800
            }),
            loadRazorpayScriptImpl: async () => {
                throw new Error('Script blocked');
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(scriptFailRes.ok, false);
        assert.equal(scriptFailRes.stage, 'script');
        assert.equal(cleared, false);

        const verifyFailRes = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: async () => ({
                keyId: 'rzp_test_public',
                razorpayOrderId: 'order_rzp_1',
                amount: 159800
            }),
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async () => ({
                status: 'authorized',
                response: {
                    razorpay_order_id: 'order_rzp_1',
                    razorpay_payment_id: 'pay_rzp_1',
                    razorpay_signature: 'bad_sig'
                }
            }),
            verifyPaymentImpl: async () => {
                const err = new Error('Payment signature verification failed.');
                err.status = 400;
                throw err;
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(verifyFailRes.ok, false);
        assert.equal(verifyFailRes.stage, 'verify');
        assert.equal(cleared, false);
    });

    it('preserves COD checkout flow alongside Razorpay and blocks duplicate submissions in Checkout.jsx', async () => {
        let codCleared = false;
        const codResult = await submitCheckoutOrder({
            cartItems: sampleCart,
            token: 'jwt-tok',
            orderPayload: {
                items: [{ productId: 1, quantity: 2 }],
                shippingAddress: sampleAddress,
                paymentMethod: 'COD'
            },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createOrderImpl: async () => ({
                success: true,
                order: { id: 'ord-cod', paymentMethod: 'COD', paymentStatus: 'pending' }
            }),
            clearCart: () => {
                codCleared = true;
            }
        });
        assert.equal(codResult.ok, true);
        assert.equal(codCleared, true);

        const checkoutSource = fs.readFileSync(
            path.join(srcDir, 'Pages/CHECKOUT/Checkout.jsx'),
            'utf8'
        );
        assert.match(checkoutSource, /value="COD"/);
        assert.match(checkoutSource, /value="RAZORPAY"/);
        assert.match(checkoutSource, /submittingRef\.current/);
        assert.doesNotMatch(checkoutSource, /RAZORPAY_KEY_SECRET/);
    });

    it('opens Razorpay Test Checkout popup with Test Key ID when backend lacks Key Secret, never marks paid or clears cart', async () => {
        let cleared = false;
        let verifyCalled = false;
        let capturedModalOptions = null;

        const createOrderMissingSecret = async () => {
            const err = new Error(
                'Online payment is currently unavailable because Razorpay Test Mode is not configured.'
            );
            err.status = 503;
            err.code = 'PAYMENT_GATEWAY_NOT_CONFIGURED';
            throw err;
        };

        // 1. Live key IDs must be rejected
        let modalOpenedForLiveKey = false;
        const liveRejected = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            publicKeyId: 'rzp_live_forbidden_key',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: createOrderMissingSecret,
            openRazorpayModalImpl: async () => {
                modalOpenedForLiveKey = true;
                return { status: 'cancelled' };
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(liveRejected.ok, false);
        assert.equal(liveRejected.stage, 'create-order');
        assert.equal(modalOpenedForLiveKey, false);
        assert.equal(cleared, false);

        // 2. Popup cancellation keeps cart intact
        const cancelledFallback = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            publicKeyId: 'rzp_test_6kz5nGEzi8uXRw',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: createOrderMissingSecret,
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async (opts) => {
                capturedModalOptions = opts;
                return { status: 'cancelled', message: 'Payment was cancelled.' };
            },
            verifyPaymentImpl: async () => {
                verifyCalled = true;
                return {};
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(cancelledFallback.ok, false);
        assert.equal(cancelledFallback.cancelled, true);
        assert.equal(capturedModalOptions.key, 'rzp_test_6kz5nGEzi8uXRw');
        assert.equal(capturedModalOptions.amount, 159800);
        assert.equal(capturedModalOptions.currency, 'INR');
        assert.equal('order_id' in capturedModalOptions, false);
        assert.equal(verifyCalled, false);
        assert.equal(cleared, false);

        // 3. Unverified frontend callback NEVER marks order paid, NEVER verifies, and NEVER clears cart
        const unverifiedCallback = await submitRazorpayCheckout({
            cartItems: sampleCart,
            token: 'jwt-tok',
            publicKeyId: 'rzp_test_6kz5nGEzi8uXRw',
            orderPayload: { items: [{ productId: 1, quantity: 2 }], shippingAddress: sampleAddress },
            fetchProductByIdImpl: async () => ({
                product: { id: 1, name: 'Classic Cotton T-Shirt', isActive: true, stock: 10 }
            }),
            createPaymentOrderImpl: createOrderMissingSecret,
            loadRazorpayScriptImpl: async () => true,
            openRazorpayModalImpl: async () => ({
                status: 'authorized',
                response: {
                    razorpay_payment_id: 'pay_test_unverified_1'
                }
            }),
            verifyPaymentImpl: async () => {
                verifyCalled = true;
                return {};
            },
            clearCart: () => {
                cleared = true;
            }
        });
        assert.equal(unverifiedCallback.ok, false);
        assert.equal(unverifiedCallback.unverifiedDemo, true);
        assert.equal(unverifiedCallback.stage, 'unverified-callback');
        assert.equal(unverifiedCallback.paymentId, 'pay_test_unverified_1');
        assert.equal(verifyCalled, false);
        assert.equal(cleared, false);
    });
});
