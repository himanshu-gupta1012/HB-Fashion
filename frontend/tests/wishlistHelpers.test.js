import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    WISHLIST_STORAGE_KEY,
    addWishlistItem,
    isProductInWishlist,
    moveWishlistItemToCart,
    readStoredWishlist,
    removeWishlistItem,
    writeStoredWishlist
} from '../src/utils/wishlistHelpers.js';
import { getAvailableSizes } from '../src/utils/productSizes.js';

const createMemoryStorage = (initial = {}) => {
    const store = new Map(Object.entries(initial));
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
};

describe('Wishlist helpers and persistence', () => {
    const dress = {
        id: 201,
        name: 'Elegant Floral Dress',
        category: 'Dresses',
        price: 1499,
        oldPrice: 1999,
        discount: '-25%',
        image: '/images/dress1.png'
    };

    const watch = {
        id: 303,
        name: 'Elegant Black Wrist Watch',
        category: 'Watch',
        price: 1499,
        oldPrice: 1799,
        image: '/images/watch1.png'
    };

    it('adds products while preventing duplicates by product ID', () => {
        let items = [];
        items = addWishlistItem(items, dress);
        items = addWishlistItem(items, dress);
        items = addWishlistItem(items, watch);

        assert.equal(items.length, 2);
        assert.equal(isProductInWishlist(items, 201), true);
        assert.equal(isProductInWishlist(items, '201'), true);
        assert.equal(isProductInWishlist(items, 999), false);

        // Saving the same product with a selectedSize updates metadata without duplicating
        items = addWishlistItem(items, { ...dress, selectedSize: 'M' });
        assert.equal(items.length, 2);
        assert.equal(items[0].selectedSize, 'M');
    });

    it('removes products cleanly by product ID', () => {
        let items = addWishlistItem(addWishlistItem([], dress), watch);
        items = removeWishlistItem(items, 201);

        assert.equal(items.length, 1);
        assert.equal(items[0].id, 303);
        assert.equal(isProductInWishlist(items, 201), false);
    });

    it('persists wishlist items in localStorage and safely handles invalid data', () => {
        const storage = createMemoryStorage();
        assert.deepEqual(readStoredWishlist(storage), []);

        const items = addWishlistItem(addWishlistItem([], dress), watch);
        writeStoredWishlist(items, storage);

        const restored = readStoredWishlist(storage);
        assert.equal(restored.length, 2);
        assert.equal(restored[0].id, 201);
        assert.equal(restored[1].id, 303);

        writeStoredWishlist([], storage);
        assert.equal(storage.getItem(WISHLIST_STORAGE_KEY), null);

        // Corrupted JSON & non-array recovery
        const brokenStorage = createMemoryStorage({ [WISHLIST_STORAGE_KEY]: '{bad-json' });
        assert.deepEqual(readStoredWishlist(brokenStorage), []);
        assert.equal(brokenStorage.getItem(WISHLIST_STORAGE_KEY), null);

        const nonArrayStorage = createMemoryStorage({ [WISHLIST_STORAGE_KEY]: '{"id":201}' });
        assert.deepEqual(readStoredWishlist(nonArrayStorage), []);
        assert.equal(nonArrayStorage.getItem(WISHLIST_STORAGE_KEY), null);

        // Deduplicates and skips invalid entries
        const dirtyStorage = createMemoryStorage({
            [WISHLIST_STORAGE_KEY]: JSON.stringify([
                null,
                { id: 201 },
                { ...dress, price: -10 },
                dress,
                { ...dress, name: 'Duplicate Dress' },
                watch
            ])
        });
        const cleaned = readStoredWishlist(dirtyStorage);
        assert.equal(cleaned.length, 2);
        assert.equal(cleaned[0].id, 201);
        assert.equal(cleaned[1].id, 303);
    });

    it('preserves category size behavior for Move to Cart', () => {
        assert.deepEqual(getAvailableSizes('Dresses'), ['S', 'M', 'L', 'XL', 'XXL']);
        assert.deepEqual(getAvailableSizes('Jeans'), ['28', '30', '32', '34', '36']);
        assert.deepEqual(getAvailableSizes('Sneakers'), ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10']);
        assert.deepEqual(getAvailableSizes('Watch'), []);
    });

    it('keeps wishlist item intact when Move to Cart fails due to zero stock or cart stock limit', () => {
        const initialWishlist = addWishlistItem([], { ...dress, selectedSize: 'M', stock: 0 });

        const outOfStockResult = moveWishlistItemToCart({
            wishlistItems: initialWishlist,
            cartItems: [],
            item: initialWishlist[0],
            selectedSize: 'M',
            liveStock: 0
        });

        assert.equal(outOfStockResult.ok, false);
        assert.equal(outOfStockResult.reason, 'OUT_OF_STOCK');
        assert.equal(outOfStockResult.wishlistItems.length, 1);
        assert.equal(outOfStockResult.cartItems.length, 0);

        // Stock is 2, cart already has 2 of product 201 in size L -> moving size M must fail without removing wishlist item
        const stockedWishlist = addWishlistItem([], { ...dress, selectedSize: 'M', stock: 2 });
        const fullCart = [{ ...dress, selectedSize: 'L', quantity: 2, stock: 2 }];

        const limitResult = moveWishlistItemToCart({
            wishlistItems: stockedWishlist,
            cartItems: fullCart,
            item: stockedWishlist[0],
            selectedSize: 'M',
            liveStock: 2
        });

        assert.equal(limitResult.ok, false);
        assert.equal(limitResult.reason, 'STOCK_LIMIT_REACHED');
        assert.equal(limitResult.wishlistItems.length, 1);
        assert.equal(limitResult.cartItems.length, 1);
        assert.equal(limitResult.cartItems[0].quantity, 2);

        // When stock allows, Move to Cart succeeds and removes the item from wishlist
        const successResult = moveWishlistItemToCart({
            wishlistItems: stockedWishlist,
            cartItems: [{ ...dress, selectedSize: 'L', quantity: 1, stock: 2 }],
            item: stockedWishlist[0],
            selectedSize: 'M',
            liveStock: 2
        });

        assert.equal(successResult.ok, true);
        assert.equal(successResult.wishlistItems.length, 0);
        assert.equal(successResult.cartItems.length, 2);
    });
});
