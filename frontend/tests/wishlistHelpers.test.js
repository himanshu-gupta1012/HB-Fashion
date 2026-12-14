import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    GUEST_WISHLIST_STORAGE_KEY,
    WISHLIST_STORAGE_KEY,
    addWishlistItem,
    getWishlistStorageKey,
    isProductInWishlist,
    loadWishlistForStorageKey,
    moveWishlistItemToCart,
    readStoredWishlist,
    removeWishlistItem,
    writeStoredWishlist
} from '../src/utils/wishlistHelpers.js';
import { GUEST_CART_STORAGE_KEY, getCartStorageKey } from '../src/utils/cartHelpers.js';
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

    it('resolves user-specific wishlist keys with ID primary, email fallback, and separate guest key', () => {
        assert.equal(getWishlistStorageKey(null), GUEST_WISHLIST_STORAGE_KEY);
        assert.equal(getWishlistStorageKey(undefined), GUEST_WISHLIST_STORAGE_KEY);
        assert.equal(getWishlistStorageKey({}), GUEST_WISHLIST_STORAGE_KEY);

        assert.equal(
            getWishlistStorageKey({ id: 'user-123', email: 'Alice@Example.com' }),
            `${WISHLIST_STORAGE_KEY}::user::user-123`
        );
        assert.equal(
            getWishlistStorageKey({ _id: 'mongo-456', email: 'Bob@Example.com' }),
            `${WISHLIST_STORAGE_KEY}::user::mongo-456`
        );
        assert.equal(
            getWishlistStorageKey({ id: '   ', email: '  Fallback@Example.com  ' }),
            `${WISHLIST_STORAGE_KEY}::user::fallback@example.com`
        );

        // Cart and Wishlist storage keys remain strictly independent
        const sampleUser = { id: 'user-123', email: 'alice@example.com' };
        assert.notEqual(getWishlistStorageKey(sampleUser), getCartStorageKey(sampleUser));
        assert.notEqual(GUEST_WISHLIST_STORAGE_KEY, GUEST_CART_STORAGE_KEY);
    });

    it('isolates wishlists per user, keeps guest wishlist separate, and restores user wishlist on re-login', () => {
        const storage = createMemoryStorage();
        const userA = { id: 'user-a', email: 'usera@example.com' };
        const userB = { id: 'user-b', email: 'userb@example.com' };

        const userAKey = getWishlistStorageKey(userA);
        const userBKey = getWishlistStorageKey(userB);
        assert.notEqual(userAKey, userBKey);
        assert.notEqual(userAKey, GUEST_WISHLIST_STORAGE_KEY);

        // 0. Guest saves an item while logged out
        const guestItems = addWishlistItem([], watch);
        writeStoredWishlist(guestItems, storage, GUEST_WISHLIST_STORAGE_KEY);

        // 1. User A logs in -> does not see guest's item and saves dress
        let userAWishlist = loadWishlistForStorageKey(userAKey, storage);
        assert.deepEqual(userAWishlist, []);

        userAWishlist = addWishlistItem(userAWishlist, dress);
        writeStoredWishlist(userAWishlist, storage, userAKey);

        // Page refresh for User A restores User A's wishlist
        const refreshedUserA = loadWishlistForStorageKey(userAKey, storage);
        assert.equal(refreshedUserA.length, 1);
        assert.equal(refreshedUserA[0].id, dress.id);

        // 2. User A logs out -> guest sees only guest wishlist, never User A's dress
        const guestAfterLogout = loadWishlistForStorageKey(GUEST_WISHLIST_STORAGE_KEY, storage);
        assert.equal(guestAfterLogout.length, 1);
        assert.equal(guestAfterLogout[0].id, watch.id);
        assert.equal(isProductInWishlist(guestAfterLogout, dress.id), false);

        // 3. User B logs in on the same browser -> sees empty wishlist, isolated from both User A and guest
        const userBWishlist = loadWishlistForStorageKey(userBKey, storage);
        assert.deepEqual(userBWishlist, []);
        assert.equal(isProductInWishlist(userBWishlist, dress.id), false);
        assert.equal(isProductInWishlist(userBWishlist, watch.id), false);

        // 4. User B logs out and User A logs back in -> User A's wishlist is restored intact
        loadWishlistForStorageKey(GUEST_WISHLIST_STORAGE_KEY, storage);
        const restoredUserA = loadWishlistForStorageKey(userAKey, storage);
        assert.equal(restoredUserA.length, 1);
        assert.equal(restoredUserA[0].id, dress.id);

        // 5. Legacy shared key data is never exposed to authenticated users or guest sessions
        storage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify([dress, watch]));
        assert.deepEqual(
            loadWishlistForStorageKey(getWishlistStorageKey({ id: 'user-c' }), storage),
            []
        );
    });
});
