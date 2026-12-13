import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import Product from '../models/Product.js';
import { SEED_PRODUCTS } from './seedProductsData.js';

/**
 * Idempotently seeds all 58 H&B Fashion products into MongoDB using bulkWrite upserts
 * keyed by `productId` so repeated runs never create duplicate products.
 */
export const seedProducts = async () => {
    const operations = SEED_PRODUCTS.map((product) => ({
        updateOne: {
            filter: { productId: product.productId },
            update: { $set: product },
            upsert: true
        }
    }));

    const result = await Product.bulkWrite(operations, { ordered: true });
    const totalCount = await Product.countDocuments({});

    return {
        seededCount: SEED_PRODUCTS.length,
        upsertedCount: result.upsertedCount || 0,
        modifiedCount: result.modifiedCount || 0,
        matchedCount: result.matchedCount || 0,
        totalCount
    };
};

const runCli = async () => {
    try {
        const dbResult = await connectDB();
        if (!dbResult.connected) {
            console.error('Cannot seed products: MONGODB_URI is not configured in .env.');
            process.exit(1);
        }

        await Product.syncIndexes();
        const summary = await seedProducts();
        console.log(
            `Seeded ${summary.seededCount} products (inserted: ${summary.upsertedCount}, matched: ${summary.matchedCount}, total in DB: ${summary.totalCount}).`
        );
    } catch (error) {
        console.error(`Product seed failed: ${error.message}`);
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.close();
        }
    }
};

const isDirectExecution =
    process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
    runCli();
}
