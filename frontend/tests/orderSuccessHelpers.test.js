import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildOrderSuccessUrl,
    classifyOrderSuccessError,
    extractOrderSuccessId
} from '../src/utils/orderSuccessHelpers.js';

describe('OrderSuccess refresh recovery helpers', () => {
    it('builds OrderSuccess URL with encoded orderId query param', () => {
        assert.equal(
            buildOrderSuccessUrl('507f1f77bcf86cd799439011'),
            '/order-success?orderId=507f1f77bcf86cd799439011'
        );
        assert.equal(buildOrderSuccessUrl(''), '/order-success');
        assert.equal(buildOrderSuccessUrl(null), '/order-success');
    });

    it('extracts orderId from route params or query string', () => {
        assert.equal(
            extractOrderSuccessId('507f1f77bcf86cd799439011', ''),
            '507f1f77bcf86cd799439011'
        );
        assert.equal(
            extractOrderSuccessId(undefined, '?orderId=507f1f77bcf86cd799439011'),
            '507f1f77bcf86cd799439011'
        );
        assert.equal(extractOrderSuccessId(undefined, '?foo=bar'), '');
        assert.equal(extractOrderSuccessId('', ''), '');
    });

    it('classifies recovery API errors cleanly for UI states', () => {
        assert.deepEqual(
            classifyOrderSuccessError({ status: 404, message: 'Order not found' }),
            { kind: 'not_found', message: 'Order not found' }
        );
        assert.deepEqual(
            classifyOrderSuccessError({ status: 400, message: 'Invalid order ID' }),
            { kind: 'not_found', message: 'Invalid order ID' }
        );
        assert.deepEqual(
            classifyOrderSuccessError({ status: 403, message: 'Forbidden' }),
            { kind: 'forbidden', message: 'You do not have permission to view this order.' }
        );
        assert.deepEqual(
            classifyOrderSuccessError({ status: 500, message: 'Server error' }),
            { kind: 'error', message: 'Server error' }
        );
    });
});
