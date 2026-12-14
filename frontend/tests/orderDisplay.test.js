import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    canCancelOrder,
    formatOrderDate,
    formatPaymentMethod,
    getOrderItemCount,
    getOrderStatusMeta,
    getPaymentStatusMeta
} from '../src/utils/orderDisplay.js';

describe('My Orders display helpers', () => {
    it('maps backend orderStatus values to user-friendly labels and tones', () => {
        assert.deepEqual(getOrderStatusMeta('placed'), { label: 'Placed', tone: 'placed' });
        assert.deepEqual(getOrderStatusMeta('confirmed'), { label: 'Processing', tone: 'confirmed' });
        assert.deepEqual(getOrderStatusMeta('shipped'), { label: 'Shipped', tone: 'shipped' });
        assert.deepEqual(getOrderStatusMeta('delivered'), { label: 'Delivered', tone: 'delivered' });
        assert.deepEqual(getOrderStatusMeta('cancelled'), { label: 'Cancelled', tone: 'cancelled' });
        assert.deepEqual(getOrderStatusMeta('unknown'), { label: 'Placed', tone: 'placed' });
    });

    it('maps backend paymentStatus and paymentMethod accurately', () => {
        assert.deepEqual(getPaymentStatusMeta('pending'), { label: 'Pending', tone: 'pending' });
        assert.deepEqual(getPaymentStatusMeta('paid'), { label: 'Paid', tone: 'paid' });
        assert.deepEqual(getPaymentStatusMeta('failed'), { label: 'Failed', tone: 'failed' });
        assert.deepEqual(getPaymentStatusMeta('refund_pending'), {
            label: 'Refund Pending',
            tone: 'refund-pending'
        });
        assert.deepEqual(getPaymentStatusMeta('refunded'), { label: 'Refunded', tone: 'refunded' });
        assert.equal(formatPaymentMethod('COD'), 'Cash on Delivery (COD)');
        assert.equal(formatPaymentMethod('RAZORPAY'), 'Online Payment (Razorpay)');
    });

    it('calculates total item count across line items and formats dates safely', () => {
        assert.equal(getOrderItemCount([]), 0);
        assert.equal(
            getOrderItemCount([
                { productId: 1, quantity: 2 },
                { productId: 201, quantity: 3 }
            ]),
            5
        );

        const formatted = formatOrderDate('2026-12-09T14:30:00.000Z');
        assert.ok(formatted.includes('2026'));
        assert.equal(formatOrderDate('invalid-date'), 'N/A');
        assert.equal(formatOrderDate(null), 'N/A');
    });

    it('shows Cancel Order action only for placed and confirmed orders', () => {
        assert.equal(canCancelOrder('placed'), true);
        assert.equal(canCancelOrder('confirmed'), true);
        assert.equal(canCancelOrder({ orderStatus: ' Placed ' }), true);
        assert.equal(canCancelOrder({ orderStatus: 'CONFIRMED' }), true);

        assert.equal(canCancelOrder('shipped'), false);
        assert.equal(canCancelOrder('delivered'), false);
        assert.equal(canCancelOrder('cancelled'), false);
        assert.equal(canCancelOrder({ orderStatus: 'shipped' }), false);
        assert.equal(canCancelOrder({ orderStatus: 'delivered' }), false);
        assert.equal(canCancelOrder({ orderStatus: 'cancelled' }), false);
        assert.equal(canCancelOrder(null), false);
        assert.equal(canCancelOrder(undefined), false);
    });
});
