import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import app from '../src/app.js';
import ContactMessage from '../src/models/ContactMessage.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(/\/([^/?]+)(\?.*)?$/, '/hb-fashion-contact-test$2');

let server;
let baseUrl;

const postContact = async (body) => {
    const response = await fetch(`${baseUrl}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await response.json();
    return { status: response.status, data };
};

describe('Contact Message API (POST /api/contact)', () => {
    before(async () => {
        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await ContactMessage.syncIndexes();

        await new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        await ContactMessage.deleteMany({});
    });

    after(async () => {
        await ContactMessage.deleteMany({});
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('rejects missing, invalid, or out-of-bounds fields with 400 and 0 DB writes', async () => {
        const invalidPayloads = [
            {},
            { name: 'A', email: 'test@example.com', subject: 'Help', message: 'Valid message content here' },
            { name: 'Aarav', email: 'not-an-email', subject: 'Order Help', message: 'Valid message content here' },
            { name: 'Aarav', email: 'test@example.com', subject: 'Hi', message: 'Valid message content here' },
            { name: 'Aarav', email: 'test@example.com', subject: 'Order Help', message: 'Too short' },
            {
                name: 'Aarav',
                email: 'test@example.com',
                subject: 'Order Help',
                message: 'x'.repeat(2001)
            }
        ];

        for (const payload of invalidPayloads) {
            const res = await postContact(payload);
            assert.equal(res.status, 400);
            assert.equal(res.data.success, false);
        }

        assert.equal(await ContactMessage.countDocuments({}), 0);
    });

    it('persists a valid contact message, trims inputs, and ignores client status overrides', async () => {
        const res = await postContact({
            name: '  Ananya Verma  ',
            email: '  Ananya.Verma@Example.com  ',
            subject: '  Order Delivery Inquiry  ',
            message: '  Hello H&B Fashion team, I would like an update on my order delivery.  ',
            status: 'resolved'
        });

        assert.equal(res.status, 201);
        assert.equal(res.data.success, true);
        assert.ok(res.data.contactMessage.id);
        assert.equal(res.data.contactMessage.name, 'Ananya Verma');
        assert.equal(res.data.contactMessage.email, 'ananya.verma@example.com');
        assert.equal(res.data.contactMessage.subject, 'Order Delivery Inquiry');
        assert.equal(res.data.contactMessage.status, 'new');

        const saved = await ContactMessage.findById(res.data.contactMessage.id);
        assert.ok(saved);
        assert.equal(saved.status, 'new');
        assert.equal(saved.email, 'ananya.verma@example.com');
    });
});
