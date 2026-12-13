import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Product from '../src/models/Product.js';
import { SEED_PRODUCTS } from '../src/seed/seedProductsData.js';
import { seedProducts } from '../src/seed/seedProducts.js';
import frontendProducts from '../../frontend/src/data/products.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(/\/([^/?]+)(\?.*)?$/, '/hb-fashion-products-test$2');

let server;
let baseUrl;

const getJson = async (path) => {
    const response = await fetch(`${baseUrl}${path}`);
    const data = await response.json();
    return { status: response.status, data };
};

describe('Product Model, Seed Script & Catalog API (/api/products)', () => {
    before(async () => {
        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await Product.syncIndexes();

        await new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        await Product.deleteMany({});
        await seedProducts();
    });

    after(async () => {
        await Product.deleteMany({});
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('keeps SEED_PRODUCTS synchronized with all 58 frontend products', () => {
        assert.equal(SEED_PRODUCTS.length, 58);
        assert.equal(SEED_PRODUCTS.length, frontendProducts.length);

        const seedById = new Map(SEED_PRODUCTS.map((p) => [p.productId, p]));
        assert.equal(seedById.size, 58);

        for (const fp of frontendProducts) {
            const sp = seedById.get(fp.id);
            assert.ok(sp, `Missing product ID ${fp.id} in SEED_PRODUCTS`);
            assert.equal(sp.name, fp.name);
            assert.equal(sp.category, fp.category);
            assert.equal(sp.price, fp.price);
            assert.equal(sp.oldPrice, fp.oldPrice);
            assert.equal(sp.discount, fp.discount);
            assert.equal(sp.image, fp.image);
            assert.equal(sp.description, fp.description);
        }
    });

    it('seeds all 58 products idempotently without creating duplicates on repeated runs', async () => {
        const secondRun = await seedProducts();
        assert.equal(secondRun.seededCount, 58);
        assert.equal(secondRun.upsertedCount, 0);
        assert.equal(secondRun.matchedCount, 58);
        assert.equal(secondRun.totalCount, 58);
        assert.equal(await Product.countDocuments({}), 58);
    });

    it('supports pagination and excludes inactive products', async () => {
        await Product.updateOne({ productId: 107 }, { $set: { isActive: false } });

        const page1 = await getJson('/api/products?page=1&limit=10');
        assert.equal(page1.status, 200);
        assert.equal(page1.data.success, true);
        assert.equal(page1.data.products.length, 10);
        assert.equal(page1.data.pagination.totalProducts, 57);
        assert.equal(page1.data.pagination.totalPages, 6);
        assert.equal(page1.data.pagination.hasNextPage, true);
        assert.equal(page1.data.pagination.hasPrevPage, false);

        const page6 = await getJson('/api/products?page=6&limit=10');
        assert.equal(page6.status, 200);
        assert.equal(page6.data.products.length, 7);
        assert.equal(page6.data.pagination.hasNextPage, false);
        assert.equal(page6.data.pagination.hasPrevPage, true);

        const allActive = await getJson('/api/products?limit=100');
        assert.equal(allActive.status, 200);
        assert.equal(allActive.data.products.length, 57);
        assert.ok(!allActive.data.products.some((p) => p.id === 107));
    });

    it('supports collection filtering, category filtering, keyword search, and price sorting', async () => {
        const menRes = await getJson('/api/products?collection=men&limit=50');
        assert.equal(menRes.status, 200);
        assert.equal(menRes.data.products.length, 12);
        assert.ok(menRes.data.products.every((p) => p.collection === 'men'));

        const sneakersRes = await getJson('/api/products?category=sneakers&limit=50');
        assert.equal(sneakersRes.status, 200);
        assert.equal(sneakersRes.data.products.length, 4);
        assert.ok(sneakersRes.data.products.every((p) => p.category === 'Sneakers'));

        const searchRes = await getJson('/api/products?q=white%20shirt&limit=50');
        assert.equal(searchRes.status, 200);
        assert.ok(searchRes.data.products.some((p) => p.id === 104));
        assert.ok(!searchRes.data.products.some((p) => p.id === 107));

        // Regex metacharacters must be safely escaped without crashing
        const regexCharRes = await getJson('/api/products?search=.*%2B%5B%5D');
        assert.equal(regexCharRes.status, 200);
        assert.deepEqual(regexCharRes.data.products, []);

        const ascRes = await getJson('/api/products?collection=women&sort=price_asc&limit=50');
        assert.equal(ascRes.status, 200);
        const ascPrices = ascRes.data.products.map((p) => p.price);
        assert.deepEqual(
            ascPrices,
            [...ascPrices].sort((a, b) => a - b)
        );

        const descRes = await getJson('/api/products?collection=women&sort=price_desc&limit=50');
        assert.equal(descRes.status, 200);
        const descPrices = descRes.data.products.map((p) => p.price);
        assert.deepEqual(
            descPrices,
            [...descPrices].sort((a, b) => b - a)
        );
    });

    it('validates invalid query parameters with 400', async () => {
        const invalidUrls = [
            '/api/products?page=0',
            '/api/products?page=abc',
            '/api/products?limit=0',
            '/api/products?limit=101',
            '/api/products?collection=kids',
            '/api/products?sort=random'
        ];

        for (const url of invalidUrls) {
            const res = await getJson(url);
            assert.equal(res.status, 400, `Expected 400 for ${url}`);
            assert.equal(res.data.success, false);
        }
    });

    it('retrieves single active product by productId, slug, or ObjectId and handles 400/404', async () => {
        const byNumeric = await getJson('/api/products/101');
        assert.equal(byNumeric.status, 200);
        assert.equal(byNumeric.data.success, true);
        assert.equal(byNumeric.data.product.id, 101);
        assert.equal(byNumeric.data.product.name, 'Classic Cotton T-Shirt');
        assert.deepEqual(byNumeric.data.product.sizes, ['S', 'M', 'L', 'XL', 'XXL']);

        const bySlug = await getJson(`/api/products/${byNumeric.data.product.slug}`);
        assert.equal(bySlug.status, 200);
        assert.equal(bySlug.data.product.id, 101);

        const byMongoId = await getJson(`/api/products/${byNumeric.data.product.mongoId}`);
        assert.equal(byMongoId.status, 200);
        assert.equal(byMongoId.data.product.id, 101);

        // Inactive product must return 404
        await Product.updateOne({ productId: 101 }, { $set: { isActive: false } });
        const inactiveRes = await getJson('/api/products/101');
        assert.equal(inactiveRes.status, 404);

        const notFoundNumeric = await getJson('/api/products/999999');
        assert.equal(notFoundNumeric.status, 404);

        const notFoundMongo = await getJson(`/api/products/${new mongoose.Types.ObjectId().toString()}`);
        assert.equal(notFoundMongo.status, 404);

        const invalidId = await getJson('/api/products/invalid!id');
        assert.equal(invalidId.status, 400);
    });
});
