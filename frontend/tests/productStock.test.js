import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getNormalizedStock, getStockStatusMeta } from '../src/utils/productStock.js';

describe('productStock display and normalization helpers', () => {
    it('normalizes valid numeric stock and returns null for untracked/legacy items', () => {
        assert.equal(getNormalizedStock(undefined), null);
        assert.equal(getNormalizedStock(null), null);
        assert.equal(getNormalizedStock({ name: 'Legacy Item' }), null);
        assert.equal(getNormalizedStock({ stock: 0 }), 0);
        assert.equal(getNormalizedStock({ stock: -3 }), 0);
        assert.equal(getNormalizedStock({ stock: 7.8 }), 7);
    });

    it('maps stock counts to In Stock, Low Stock, and Out of Stock metadata', () => {
        assert.equal(getStockStatusMeta({ name: 'Legacy' }), null);

        const outMeta = getStockStatusMeta({ stock: 0 });
        assert.equal(outMeta.status, 'out_of_stock');
        assert.equal(outMeta.label, 'Out of Stock');
        assert.equal(outMeta.tone, 'out-of-stock');

        const lowMeta = getStockStatusMeta({ stock: 3 });
        assert.equal(lowMeta.status, 'low_stock');
        assert.equal(lowMeta.label, 'Low Stock (3 left)');
        assert.equal(lowMeta.tone, 'low-stock');

        const inMeta = getStockStatusMeta({ stock: 25 });
        assert.equal(inMeta.status, 'in_stock');
        assert.equal(inMeta.shortLabel, 'In Stock');
        assert.equal(inMeta.label, 'In Stock (25 available)');
        assert.equal(inMeta.tone, 'in-stock');
    });
});
