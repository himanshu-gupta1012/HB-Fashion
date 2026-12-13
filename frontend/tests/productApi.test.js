import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildProductsQueryString,
    fetchProductById,
    fetchProducts,
    normalizeCatalogProduct
} from '../src/utils/productApi.js';
import { addCartItem, getCartItemKey } from '../src/utils/cartHelpers.js';
import { addWishlistItem, removeWishlistItem } from '../src/utils/wishlistHelpers.js';

const originalFetch = globalThis.fetch;

describe('productApi client helpers', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('normalizes MongoDB product objects while preserving numeric id', () => {
        assert.equal(normalizeCatalogProduct(null), null);
        const normalized = normalizeCatalogProduct({
            _id: 'mongo-obj-id',
            productId: 101,
            name: 'Classic Cotton T-Shirt',
            category: 'T-Shirts',
            collection: 'men',
            price: 799,
            sizes: ['S', 'M', 'L']
        });

        assert.equal(normalized.id, 101);
        assert.equal(normalized.productId, 101);
        assert.deepEqual(normalized.sizes, ['S', 'M', 'L']);
    });

    it('builds query strings for pagination, collection, category, search, and sort', () => {
        assert.equal(buildProductsQueryString({}), '');
        assert.equal(
            buildProductsQueryString({
                page: 2,
                limit: 12,
                collection: 'men',
                category: 'All',
                q: 'white shirt',
                sort: 'low-to-high'
            }),
            '?page=2&limit=12&collection=men&q=white+shirt&sort=price_asc'
        );
        assert.equal(
            buildProductsQueryString({
                collection: 'Women',
                category: 'Dresses',
                sort: 'high-to-low'
            }),
            '?collection=women&category=Dresses&sort=price_desc'
        );
    });

    it('fetches paginated products from GET /api/products and normalizes items', async () => {
        let capturedUrl = '';
        globalThis.fetch = async (url) => {
            capturedUrl = String(url);
            return new Response(
                JSON.stringify({
                    success: true,
                    products: [
                        {
                            productId: 101,
                            name: 'Classic Cotton T-Shirt',
                            category: 'T-Shirts',
                            collection: 'men',
                            price: 799,
                            sizes: ['S', 'M', 'L', 'XL', 'XXL']
                        }
                    ],
                    pagination: {
                        page: 1,
                        limit: 12,
                        totalProducts: 58,
                        totalPages: 5,
                        hasNextPage: true,
                        hasPrevPage: false
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const result = await fetchProducts({ page: 1, limit: 12, collection: 'men' });
        assert.ok(capturedUrl.endsWith('/api/products?page=1&limit=12&collection=men'));
        assert.equal(result.products.length, 1);
        assert.equal(result.products[0].id, 101);
        assert.equal(result.pagination.totalProducts, 58);
        assert.equal(result.pagination.totalPages, 5);
    });

    it('fetches a single product from GET /api/products/:id and preserves 404/network errors', async () => {
        await assert.rejects(() => fetchProductById('   '), (err) => {
            assert.equal(err.status, 400);
            assert.equal(err.message, 'Invalid product ID');
            return true;
        });

        globalThis.fetch = async () =>
            new Response(JSON.stringify({ success: false, message: 'Product not found' }), {
                status: 404,
                headers: { 'Content-Type': 'application/json' }
            });

        await assert.rejects(() => fetchProductById('999999'), (err) => {
            assert.equal(err.status, 404);
            assert.equal(err.message, 'Product not found');
            return true;
        });

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => fetchProductById('101'), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });

    it('preserves Cart, Checkout payload, and Wishlist Move-to-Cart compatibility for MongoDB products', () => {
        const mongoProduct = normalizeCatalogProduct({
            _id: '65f000000000000000000101',
            productId: 101,
            name: 'Classic Cotton T-Shirt',
            slug: 'classic-cotton-t-shirt-101',
            category: 'T-Shirts',
            collection: 'men',
            price: 799,
            oldPrice: 999,
            discount: '-20%',
            image: '/images/mentshirt1.png',
            sizes: ['S', 'M', 'L', 'XL', 'XXL']
        });

        // Product Details -> Add to Cart -> Checkout payload
        let cart = addCartItem([], { ...mongoProduct, selectedSize: 'M' }, 2);
        cart = addCartItem(cart, { ...mongoProduct, selectedSize: 'L' }, 1);
        assert.equal(cart.length, 2);
        assert.equal(getCartItemKey(cart[0].id, cart[0].selectedSize), '101::M');

        const checkoutItems = cart.map((item) => ({
            productId: item.id,
            quantity: item.quantity,
            ...(item.selectedSize ? { selectedSize: item.selectedSize } : {})
        }));
        assert.deepEqual(checkoutItems, [
            { productId: 101, quantity: 2, selectedSize: 'M' },
            { productId: 101, quantity: 1, selectedSize: 'L' }
        ]);

        // Product Details -> Add to Wishlist -> Move to Cart
        let wishlist = addWishlistItem([], { ...mongoProduct, selectedSize: 'XL' });
        assert.equal(wishlist.length, 1);
        assert.equal(wishlist[0].id, 101);
        assert.equal(wishlist[0].selectedSize, 'XL');

        cart = addCartItem(cart, wishlist[0], 1);
        wishlist = removeWishlistItem(wishlist, wishlist[0].id);
        assert.equal(wishlist.length, 0);
        assert.equal(cart.length, 3);
        assert.equal(cart[2].selectedSize, 'XL');
    });
});
