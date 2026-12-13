import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    CART_STORAGE_KEY,
    GUEST_CART_STORAGE_KEY,
    addCartItem,
    addCartItemWithResult,
    getCartItemKey,
    getCartStorageKey,
    getCartStockIssues,
    getProductQuantityInCart,
    loadCartForStorageKey,
    readStoredCart,
    removeCartItem,
    syncCartItemsStock,
    updateCartItemQuantity,
    updateCartItemQuantityWithResult,
    writeStoredCart
} from '../src/utils/cartHelpers.js';

const createMemoryStorage = (initial = {}) => {
    const store = new Map(Object.entries(initial));
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
};

describe('Cart size-aware helpers and persistence', () => {
    const tee = {
        id: 101,
        name: 'Classic Cotton T-Shirt',
        category: 'T-Shirts',
        price: 799,
        oldPrice: 999,
        image: '/images/mentshirt1.png'
    };

    it('treats the same product with different sizes as separate cart items', () => {
        let items = [];
        items = addCartItem(items, { ...tee, selectedSize: 'M' }, 1);
        items = addCartItem(items, { ...tee, selectedSize: 'L' }, 2);
        items = addCartItem(items, tee, 1);

        assert.equal(items.length, 3);
        assert.equal(getCartItemKey(101, 'M'), '101::M');
        assert.equal(getCartItemKey(101, 'L'), '101::L');
        assert.equal(getCartItemKey(101), '101::');

        items = addCartItem(items, { ...tee, selectedSize: 'M' }, 2);
        assert.equal(items.length, 3);
        assert.equal(items[0].quantity, 3);
        assert.equal(items[1].quantity, 2);
        assert.equal(items[2].quantity, 1);
    });

    it('updates quantity and removes only the matching (id, selectedSize) item', () => {
        let items = [];
        items = addCartItem(items, { ...tee, selectedSize: 'M' }, 2);
        items = addCartItem(items, { ...tee, selectedSize: 'L' }, 1);

        items = updateCartItemQuantity(items, 101, 'increase', 'L');
        assert.equal(items[0].quantity, 2);
        assert.equal(items[1].quantity, 2);

        items = updateCartItemQuantity(items, 101, 'decrease', 'M');
        assert.equal(items[0].quantity, 1);
        assert.equal(items[1].quantity, 2);

        // Decreasing at 1 clamps to 1
        items = updateCartItemQuantity(items, 101, 'decrease', 'M');
        assert.equal(items[0].quantity, 1);

        items = removeCartItem(items, 101, 'M');
        assert.equal(items.length, 1);
        assert.equal(items[0].selectedSize, 'L');
    });

    it('persists cart items to localStorage and handles missing or invalid data safely', () => {
        const storage = createMemoryStorage();
        assert.deepEqual(readStoredCart(storage), []);

        const items = addCartItem(
            addCartItem([], { ...tee, selectedSize: 'M' }, 2),
            { ...tee, selectedSize: 'L' },
            1
        );
        writeStoredCart(items, storage);

        const restored = readStoredCart(storage);
        assert.equal(restored.length, 2);
        assert.equal(restored[0].selectedSize, 'M');
        assert.equal(restored[0].quantity, 2);
        assert.equal(restored[1].selectedSize, 'L');
        assert.equal(restored[1].quantity, 1);

        // Clearing cart removes storage entry and restores empty array
        writeStoredCart([], storage);
        assert.equal(storage.getItem(CART_STORAGE_KEY), null);
        assert.deepEqual(readStoredCart(storage), []);

        // Corrupted JSON or non-array clears storage and returns []
        const brokenJsonStorage = createMemoryStorage({ [CART_STORAGE_KEY]: '{not-json' });
        assert.deepEqual(readStoredCart(brokenJsonStorage), []);
        assert.equal(brokenJsonStorage.getItem(CART_STORAGE_KEY), null);

        const nonArrayStorage = createMemoryStorage({ [CART_STORAGE_KEY]: '{"id":1}' });
        assert.deepEqual(readStoredCart(nonArrayStorage), []);
        assert.equal(nonArrayStorage.getItem(CART_STORAGE_KEY), null);

        // Filters invalid entries and normalizes valid ones
        const mixedStorage = createMemoryStorage({
            [CART_STORAGE_KEY]: JSON.stringify([
                null,
                { id: 1 },
                { id: 101, name: 'Classic Cotton T-Shirt', price: -5, quantity: 1 },
                { id: 101, name: 'Classic Cotton T-Shirt', price: 799, selectedSize: ' M ', quantity: 2.9 }
            ])
        });
        const sanitized = readStoredCart(mixedStorage);
        assert.equal(sanitized.length, 1);
        assert.equal(sanitized[0].selectedSize, 'M');
        assert.equal(sanitized[0].quantity, 2);
    });

    it('rejects adding products when stock is zero', () => {
        const outOfStockTee = { ...tee, stock: 0, selectedSize: 'M' };
        const result = addCartItemWithResult([], outOfStockTee, 1);

        assert.equal(result.ok, false);
        assert.equal(result.reason, 'OUT_OF_STOCK');
        assert.equal(result.items.length, 0);
        assert.equal(result.availableStock, 0);
    });

    it('enforces stock limits and aggregates quantities across multiple sizes', () => {
        const stockedTee = { ...tee, stock: 4 };

        const first = addCartItemWithResult([], { ...stockedTee, selectedSize: 'M' }, 2);
        assert.equal(first.ok, true);
        assert.equal(first.totalProductQuantity, 2);

        const second = addCartItemWithResult(first.items, { ...stockedTee, selectedSize: 'L' }, 2);
        assert.equal(second.ok, true);
        assert.equal(second.totalProductQuantity, 4);
        assert.equal(getProductQuantityInCart(second.items, 101), 4);

        // Total across M (2) + L (2) is 4 === stock (4), so adding XL or more M must fail
        const atLimit = addCartItemWithResult(second.items, { ...stockedTee, selectedSize: 'XL' }, 1);
        assert.equal(atLimit.ok, false);
        assert.equal(atLimit.reason, 'STOCK_LIMIT_REACHED');
        assert.equal(atLimit.items.length, 2);
        assert.equal(getProductQuantityInCart(atLimit.items, 101), 4);

        // Requesting more than remaining allowance in one step also fails without partial mutation
        const partial = addCartItemWithResult([], { ...stockedTee, selectedSize: 'M' }, 2);
        const exceed = addCartItemWithResult(partial.items, { ...stockedTee, selectedSize: 'L' }, 3);
        assert.equal(exceed.ok, false);
        assert.equal(exceed.reason, 'EXCEEDS_STOCK');
        assert.equal(getProductQuantityInCart(exceed.items, 101), 2);
    });

    it('blocks quantity increase at stock limit while allowing decrease and detects stale localStorage stock', () => {
        let items = [];
        items = addCartItem(items, { ...tee, stock: 3, selectedSize: 'M' }, 2);
        items = addCartItem(items, { ...tee, stock: 3, selectedSize: 'L' }, 1);

        const blockedInc = updateCartItemQuantityWithResult(items, 101, 'increase', 'M');
        assert.equal(blockedInc.ok, false);
        assert.equal(blockedInc.reason, 'STOCK_LIMIT_REACHED');
        assert.equal(blockedInc.items[0].quantity, 2);
        assert.equal(blockedInc.items[1].quantity, 1);

        // Decreasing remains allowed
        const decRes = updateCartItemQuantityWithResult(items, 101, 'decrease', 'M');
        assert.equal(decRes.ok, true);
        assert.equal(decRes.items[0].quantity, 1);

        // Stale localStorage quantity (total 3, live stock dropped to 2)
        const synced = syncCartItemsStock(items, { 101: 2 });
        assert.equal(synced[0].stock, 2);
        assert.equal(synced[1].stock, 2);

        const issues = getCartStockIssues(synced, { 101: 2 });
        assert.equal(issues.length, 1);
        assert.equal(issues[0].reason, 'EXCEEDS_STOCK');
        assert.equal(issues[0].totalQuantity, 3);
        assert.equal(issues[0].availableStock, 2);

        // Live stock dropped to 0
        const zeroIssues = getCartStockIssues(synced, { 101: 0 });
        assert.equal(zeroIssues[0].reason, 'OUT_OF_STOCK');
    });

    it('preserves uncapped behaviour for legacy/test items without a stock field', () => {
        let items = addCartItem([], { ...tee, selectedSize: 'M' }, 60);
        assert.equal(items[0].quantity, 60);

        const incRes = updateCartItemQuantityWithResult(items, 101, 'increase', 'M');
        assert.equal(incRes.ok, true);
        assert.equal(incRes.items[0].quantity, 61);
        assert.equal(getCartStockIssues(incRes.items).length, 0);
    });

    it('isolates cart items and stock calculations per authenticated user across logout and login', () => {
        const storage = createMemoryStorage();
        const user2 = { id: 'user-2', email: 'user2@example.com' };
        const user9 = { id: 'user-9', email: 'user9@example.com' };

        const jeans103 = {
            id: 103,
            name: 'Casual Denim Jeans',
            category: 'Jeans',
            price: 1299,
            stock: 25,
            selectedSize: '32'
        };

        const user2Key = getCartStorageKey(user2);
        const user9Key = getCartStorageKey(user9);
        assert.notEqual(user2Key, user9Key);
        assert.notEqual(user2Key, GUEST_CART_STORAGE_KEY);
        assert.equal(getCartStorageKey(null), GUEST_CART_STORAGE_KEY);

        // 1. User2 logs in and adds 10 units of Product 103
        let user2Cart = loadCartForStorageKey(user2Key, storage);
        const addUser2 = addCartItemWithResult(user2Cart, jeans103, 10);
        assert.equal(addUser2.ok, true);
        user2Cart = addUser2.items;
        writeStoredCart(user2Cart, storage, user2Key);

        // 2. User2 logs out -> guest cart must be empty and must NOT contain User2's items
        const guestCartAfterLogout = loadCartForStorageKey(GUEST_CART_STORAGE_KEY, storage);
        assert.deepEqual(guestCartAfterLogout, []);
        assert.equal(getProductQuantityInCart(guestCartAfterLogout, 103), 0);

        // 3. User9 logs in in the same browser -> sees 0 in bag and can add up to full 25 stock
        let user9Cart = loadCartForStorageKey(user9Key, storage);
        assert.deepEqual(user9Cart, []);
        assert.equal(getProductQuantityInCart(user9Cart, 103), 0);

        const addUser9 = addCartItemWithResult(user9Cart, jeans103, 25);
        assert.equal(addUser9.ok, true);
        assert.equal(addUser9.totalProductQuantity, 25);
        user9Cart = addUser9.items;
        writeStoredCart(user9Cart, storage, user9Key);

        // 4. User9 logs out and User2 logs back in -> User2's own 10 units remain preserved
        loadCartForStorageKey(GUEST_CART_STORAGE_KEY, storage);
        const restoredUser2 = loadCartForStorageKey(user2Key, storage);
        assert.equal(getProductQuantityInCart(restoredUser2, 103), 10);

        // 5. Guest items added while logged out merge only into the signing-in user and clear guest storage
        const guestAdd = addCartItemWithResult([], jeans103, 2);
        writeStoredCart(guestAdd.items, storage, GUEST_CART_STORAGE_KEY);

        const user10Key = getCartStorageKey({ id: 'user-10', email: 'user10@example.com' });
        const user10Cart = loadCartForStorageKey(user10Key, storage);
        assert.equal(getProductQuantityInCart(user10Cart, 103), 2);
        assert.deepEqual(readStoredCart(storage, GUEST_CART_STORAGE_KEY), []);

        // Subsequent User11 login receives empty cart without inheriting User10's merged items
        const user11Key = getCartStorageKey({ id: 'user-11', email: 'user11@example.com' });
        const user11Cart = loadCartForStorageKey(user11Key, storage);
        assert.deepEqual(user11Cart, []);
    });
});
