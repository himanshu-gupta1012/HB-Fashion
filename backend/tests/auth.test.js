import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import app from '../src/app.js';
import User from '../src/models/User.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(/\/([^/?]+)(\?.*)?$/, '/hb-fashion-test$2');
const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;
const originalGoogleClientId = process.env.GOOGLE_CLIENT_ID;
const originalJwtSecret = process.env.JWT_SECRET;

let server;
let baseUrl;

const postJson = async (path, body) => {
    const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await response.json();
    return { status: response.status, data };
};

describe('Authentication & Google Login API', () => {
    before(async () => {
        process.env.GOOGLE_CLIENT_ID =
            originalGoogleClientId || 'test-google-client-id.apps.googleusercontent.com';
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-hb-fashion-integration-tests';

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await User.syncIndexes();

        await new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
        process.env.GOOGLE_CLIENT_ID =
            originalGoogleClientId || 'test-google-client-id.apps.googleusercontent.com';
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-hb-fashion-integration-tests';
        await User.deleteMany({});
    });

    after(async () => {
        OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
        await User.deleteMany({});
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('returns health status with connected database', async () => {
        const response = await fetch(`${baseUrl}/api/health`);
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.success, true);
        assert.equal(data.database, 'connected');
    });

    it('rejects missing or empty Google credential with 400', async () => {
        const res1 = await postJson('/api/auth/google', {});
        assert.equal(res1.status, 400);
        assert.equal(res1.data.success, false);

        const res2 = await postJson('/api/auth/google', { credential: '   ' });
        assert.equal(res2.status, 400);
        assert.equal(res2.data.success, false);
    });

    it('returns 500 when GOOGLE_CLIENT_ID or JWT_SECRET is missing', async () => {
        process.env.GOOGLE_CLIENT_ID = '';
        const noClientIdRes = await postJson('/api/auth/google', { credential: 'some.token.value' });
        assert.equal(noClientIdRes.status, 500);
        assert.equal(noClientIdRes.data.success, false);

        process.env.GOOGLE_CLIENT_ID =
            originalGoogleClientId || 'test-google-client-id.apps.googleusercontent.com';
        process.env.JWT_SECRET = '';
        const noSecretRes = await postJson('/api/auth/google', { credential: 'some.token.value' });
        assert.equal(noSecretRes.status, 500);
        assert.equal(noSecretRes.data.success, false);
    });

    it('rejects malformed Google ID token with 401 via real OAuth2Client verification', async () => {
        const res = await postJson('/api/auth/google', { credential: 'not.a.valid.google.jwt' });
        assert.equal(res.status, 401);
        assert.equal(res.data.success, false);
        assert.equal(res.data.message, 'Invalid or expired Google credential');
    });

    it('rejects Google accounts whose email is not verified with 401', async () => {
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-unverified',
                email: 'unverified@example.com',
                email_verified: false,
                name: 'Unverified User'
            })
        });

        const res = await postJson('/api/auth/google', { credential: 'mock-token' });
        assert.equal(res.status, 401);
        assert.equal(res.data.success, false);
        assert.equal(res.data.message, 'Google account email is not verified');

        const userCount = await User.countDocuments({ email: 'unverified@example.com' });
        assert.equal(userCount, 0);
    });

    it('creates a new Google user, ignores untrusted body fields, and issues a matching JWT', async () => {
        let verifiedOptions = null;
        OAuth2Client.prototype.verifyIdToken = async (options) => {
            verifiedOptions = options;
            return {
                getPayload: () => ({
                    sub: 'google-sub-1001',
                    email: 'Aria.Style@Example.com',
                    email_verified: true,
                    name: 'Aria Style'
                })
            };
        };

        const res = await postJson('/api/auth/google', {
            credential: 'valid-google-id-token',
            email: 'spoofed@attacker.com',
            name: 'Spoofed Name',
            googleId: 'spoofed-sub'
        });

        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
        assert.equal(verifiedOptions.idToken, 'valid-google-id-token');
        assert.equal(verifiedOptions.audience, process.env.GOOGLE_CLIENT_ID);

        assert.equal(res.data.user.email, 'aria.style@example.com');
        assert.equal(res.data.user.name, 'Aria Style');
        assert.equal(res.data.user.phone, '');
        assert.ok(res.data.user.id);
        assert.equal(res.data.user.password, undefined);
        assert.equal(res.data.user.googleId, undefined);

        const decoded = jwt.verify(res.data.token, process.env.JWT_SECRET);
        assert.equal(decoded.id, String(res.data.user.id));
        assert.equal(decoded.exp - decoded.iat, 86400);

        const savedUser = await User.findOne({ email: 'aria.style@example.com' }).select('+password');
        assert.ok(savedUser);
        assert.equal(savedUser.authProvider, 'google');
        assert.equal(savedUser.googleId, 'google-sub-1001');
        assert.equal(savedUser.password, undefined);
    });

    it('logs in an existing Google user without creating a duplicate document', async () => {
        await User.create({
            name: 'Existing Google User',
            email: 'existing.google@example.com',
            googleId: 'google-sub-2002',
            authProvider: 'google'
        });

        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-2002',
                email: 'existing.google@example.com',
                email_verified: true,
                name: 'Existing Google User'
            })
        });

        const res = await postJson('/api/auth/google', { credential: 'valid-google-id-token' });
        assert.equal(res.status, 200);
        assert.equal(res.data.success, true);
        assert.equal(res.data.user.email, 'existing.google@example.com');

        const count = await User.countDocuments({ email: 'existing.google@example.com' });
        assert.equal(count, 1);
    });

    it('links Google login to an existing local email/password user without overwriting password or creating duplicate', async () => {
        const signupRes = await postJson('/api/auth/signup', {
            name: 'Local User',
            email: 'local.user@example.com',
            phone: '9876543210',
            password: 'StrongPassword123'
        });
        assert.equal(signupRes.status, 201);

        const beforeUser = await User.findOne({ email: 'local.user@example.com' }).select('+password');
        const originalHash = beforeUser.password;

        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-3003',
                email: 'local.user@example.com',
                email_verified: true,
                name: 'Different Google Display Name'
            })
        });

        const googleRes = await postJson('/api/auth/google', { credential: 'valid-google-id-token' });
        assert.equal(googleRes.status, 200);
        assert.equal(googleRes.data.success, true);
        assert.equal(googleRes.data.user.email, 'local.user@example.com');
        assert.equal(googleRes.data.user.name, 'Local User');
        assert.equal(googleRes.data.user.phone, '9876543210');

        const count = await User.countDocuments({ email: 'local.user@example.com' });
        assert.equal(count, 1);

        const afterUser = await User.findOne({ email: 'local.user@example.com' }).select('+password');
        assert.equal(afterUser.password, originalHash);
        assert.equal(afterUser.authProvider, 'local');
        assert.equal(afterUser.googleId, 'google-sub-3003');

        const localLoginRes = await postJson('/api/auth/login', {
            email: 'local.user@example.com',
            password: 'StrongPassword123'
        });
        assert.equal(localLoginRes.status, 200);
        assert.equal(localLoginRes.data.success, true);

        const googleDecoded = jwt.verify(googleRes.data.token, process.env.JWT_SECRET);
        const localDecoded = jwt.verify(localLoginRes.data.token, process.env.JWT_SECRET);
        assert.equal(googleDecoded.id, localDecoded.id);
        assert.equal(googleDecoded.exp - googleDecoded.iat, localDecoded.exp - localDecoded.iat);
    });

    it('rejects login if email is already linked to a different googleId', async () => {
        await User.create({
            name: 'Bound User',
            email: 'bound@example.com',
            googleId: 'google-sub-original',
            authProvider: 'google'
        });

        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-different',
                email: 'bound@example.com',
                email_verified: true,
                name: 'Bound User'
            })
        });

        const res = await postJson('/api/auth/google', { credential: 'valid-google-id-token' });
        assert.equal(res.status, 401);
        assert.equal(res.data.success, false);
        assert.equal(res.data.message, 'Google account verification failed');
    });
});
