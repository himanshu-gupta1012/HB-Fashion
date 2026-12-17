const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

let razorpayScriptPromise = null;

const requestPaymentApi = async (token, path, body, fallbackErrorMessage, signal) => {
    if (!token || typeof token !== 'string' || !token.trim()) {
        const error = new Error('Please log in to complete your payment.');
        error.status = 401;
        throw error;
    }

    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/payments${path}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token.trim()}`
            },
            body: JSON.stringify(body),
            ...(signal ? { signal } : {})
        });
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw err;
        }
        throw new Error(
            'Unable to connect to the server. Please make sure the backend is running and try again.',
            { cause: err }
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        const error = new Error(data.message || fallbackErrorMessage);
        error.status = response.status;
        if (data?.code) {
            error.code = data.code;
        }
        if (data?.stockError) {
            error.stockError = data.stockError;
        }
        throw error;
    }

    return data;
};

/**
 * Requests a server-calculated Razorpay Test Mode order via POST /api/payments/create-order.
 */
export const createRazorpayPaymentOrder = async (token, orderPayload, options = {}) =>
    requestPaymentApi(
        token,
        '/create-order',
        orderPayload,
        'Unable to initiate online payment. Please try again or choose Cash on Delivery.',
        options?.signal
    );

/**
 * Verifies a completed Razorpay payment signature via POST /api/payments/verify.
 */
export const verifyRazorpayPayment = async (token, verificationPayload, options = {}) =>
    requestPaymentApi(
        token,
        '/verify',
        verificationPayload,
        'Unable to verify payment. Please contact support if amount was debited.',
        options?.signal
    );

/**
 * Dynamically loads Razorpay Checkout.js on demand when online payment is selected.
 */
export const loadRazorpayCheckoutScript = () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return Promise.reject(
            new Error(
                'Online payment is unavailable in this environment. Please use Cash on Delivery (COD).'
            )
        );
    }

    if (typeof window.Razorpay === 'function') {
        return Promise.resolve(true);
    }

    if (razorpayScriptPromise) {
        return razorpayScriptPromise;
    }

    razorpayScriptPromise = new Promise((resolve, reject) => {
        const existingScript = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
        if (existingScript) {
            existingScript.addEventListener('load', () => resolve(true), { once: true });
            existingScript.addEventListener(
                'error',
                () => {
                    razorpayScriptPromise = null;
                    reject(
                        new Error(
                            'Unable to load Razorpay payment gateway. Please check your connection or use Cash on Delivery (COD).'
                        )
                    );
                },
                { once: true }
            );
            return;
        }

        const script = document.createElement('script');
        script.src = RAZORPAY_SCRIPT_URL;
        script.async = true;
        script.onload = () => resolve(true);
        script.onerror = () => {
            razorpayScriptPromise = null;
            reject(
                new Error(
                    'Unable to load Razorpay payment gateway. Please check your connection or use Cash on Delivery (COD).'
                )
            );
        };
        document.body.appendChild(script);
    });

    return razorpayScriptPromise;
};
