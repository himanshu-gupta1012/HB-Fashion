import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import allProducts, { accessoriesProducts, womenProducts } from '../src/data/products.js';
import {
    buildProductsSearchUrl,
    searchProducts,
    sortProducts
} from '../src/utils/productSearch.js';

describe('Global product search helpers', () => {
    it('searches across all 58 products when query is empty or whitespace', () => {
        assert.equal(allProducts.length, 58);
        assert.equal(searchProducts(allProducts, '').length, 58);
        assert.equal(searchProducts(allProducts, '   ').length, 58);
    });

    it('matches products by name and category case-insensitively', () => {
        const shirtMatches = searchProducts(allProducts, 'shirt');
        assert.ok(shirtMatches.length > 0);
        assert.ok(shirtMatches.some((p) => p.id === 104));
        assert.ok(shirtMatches.some((p) => p.id === 101));

        const whiteShirtMatches = searchProducts(allProducts, 'white shirt');
        assert.ok(whiteShirtMatches.some((p) => p.id === 104));
        assert.ok(!whiteShirtMatches.some((p) => p.id === 107));

        const walletMatches = searchProducts(allProducts, 'Wallet');
        assert.equal(walletMatches.length, 2);
        assert.deepEqual(
            walletMatches.map((p) => p.id),
            [301, 309]
        );
    });

    it('returns empty array when no products match and builds clean URLs', () => {
        assert.deepEqual(searchProducts(allProducts, 'nonexistent-item-xyz'), []);
        assert.equal(buildProductsSearchUrl('casual shirt'), '/products?q=casual%20shirt');
        assert.equal(buildProductsSearchUrl('   '), '/products');
    });

    it('sorts products by price without mutating the original array', () => {
        const sample = [
            { id: 1, price: 1500 },
            { id: 2, price: 500 },
            { id: 3, price: 1000 }
        ];

        const asc = sortProducts(sample, 'low-to-high');
        assert.deepEqual(
            asc.map((p) => p.price),
            [500, 1000, 1500]
        );
        assert.deepEqual(
            sample.map((p) => p.price),
            [1500, 500, 1000]
        );

        const desc = sortProducts(sample, 'high-to-low');
        assert.deepEqual(
            desc.map((p) => p.price),
            [1500, 1000, 500]
        );

        // Verify Women & Accessories catalog sorting preserves original arrays
        const womenIdsBefore = womenProducts.map((p) => p.id);
        const womenAsc = sortProducts(womenProducts, 'low-to-high');
        assert.ok(womenAsc[0].price <= womenAsc[womenAsc.length - 1].price);
        assert.deepEqual(
            womenProducts.map((p) => p.id),
            womenIdsBefore
        );

        const accIdsBefore = accessoriesProducts.map((p) => p.id);
        const accDesc = sortProducts(accessoriesProducts, 'high-to-low');
        assert.ok(accDesc[0].price >= accDesc[accDesc.length - 1].price);
        assert.deepEqual(
            accessoriesProducts.map((p) => p.id),
            accIdsBefore
        );
    });
});
