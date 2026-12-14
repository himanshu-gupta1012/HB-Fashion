import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';

const app = createApp({ rateLimits: { auth: { limit: 200 } } });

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

const requestJson = async (method, path, { body, token } = {}) => {
    const headers = {};
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json();
    return { status: response.status, data };
};

const createAndLoginLocalUser = async ({
    name = 'Ananya Rao',
    email = 'ananya@example.com',
    phone = '9876543210',
    password = 'Password123!'
} = {}) => {
    const signupRes = await postJson('/api/auth/signup', {
        name,
        email,
        phone,
        password
    });
    assert.equal(signupRes.status, 201);

    const loginRes = await postJson('/api/auth/login', {
        email,
        password
    });
    assert.equal(loginRes.status, 200);

    return {
        token: loginRes.data.token,
        user: loginRes.data.user
    };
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

    it('rejects unauthenticated requests to GET and PATCH /api/auth/me with 401', async () => {
        const getNoToken = await requestJson('GET', '/api/auth/me');
        assert.equal(getNoToken.status, 401);
        assert.equal(getNoToken.data.success, false);

        const patchNoToken = await requestJson('PATCH', '/api/auth/me', {
            body: { name: 'Updated Name' }
        });
        assert.equal(patchNoToken.status, 401);
        assert.equal(patchNoToken.data.success, false);

        const getInvalidToken = await requestJson('GET', '/api/auth/me', {
            token: 'not.a.valid.jwt'
        });
        assert.equal(getInvalidToken.status, 401);
        assert.equal(getInvalidToken.data.success, false);
    });

    it('returns authenticated user safe profile from GET /api/auth/me without password or googleId', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Priya Sharma',
            email: 'priya.me@example.com',
            phone: '9876543210'
        });

        const getRes = await requestJson('GET', '/api/auth/me', { token });
        assert.equal(getRes.status, 200);
        assert.equal(getRes.data.success, true);
        assert.deepEqual(getRes.data.user, {
            id: String(user.id),
            name: 'Priya Sharma',
            email: 'priya.me@example.com',
            phone: '9876543210',
            authProvider: 'local'
        });
        assert.equal(getRes.data.user.password, undefined);
        assert.equal(getRes.data.user.googleId, undefined);
        assert.equal('password' in getRes.data.user, false);
    });

    it('updates trimmed name and valid phone via PATCH /api/auth/me without returning password hash', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Rohan Mehta',
            email: 'rohan.me@example.com',
            phone: '9876543210'
        });

        const patchRes = await requestJson('PATCH', '/api/auth/me', {
            token,
            body: {
                name: '  Rohan K. Mehta  ',
                phone: '  +91 9876543210  '
            }
        });

        assert.equal(patchRes.status, 200);
        assert.equal(patchRes.data.success, true);
        assert.deepEqual(patchRes.data.user, {
            id: String(user.id),
            name: 'Rohan K. Mehta',
            email: 'rohan.me@example.com',
            phone: '+91 9876543210',
            authProvider: 'local'
        });
        assert.equal(patchRes.data.user.password, undefined);
        assert.equal('password' in patchRes.data.user, false);

        const persisted = await User.findById(user.id).select('+password');
        assert.equal(persisted.name, 'Rohan K. Mehta');
        assert.equal(persisted.phone, '+91 9876543210');
        assert.ok(persisted.password);
    });

    it('rejects email modification and unexpected fields on PATCH /api/auth/me', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Meera Nair',
            email: 'meera.me@example.com',
            phone: '9876543210'
        });

        const emailModifyRes = await requestJson('PATCH', '/api/auth/me', {
            token,
            body: {
                name: 'Meera Updated',
                email: 'hacked@example.com'
            }
        });
        assert.equal(emailModifyRes.status, 400);
        assert.equal(emailModifyRes.data.success, false);
        assert.match(emailModifyRes.data.message, /email/i);

        const unexpectedFields = [
            { password: 'NewPassword123' },
            { authProvider: 'google' },
            { googleId: 'spoof-sub' },
            { role: 'admin', name: 'Meera Updated' },
            {}
        ];

        for (const payload of unexpectedFields) {
            const res = await requestJson('PATCH', '/api/auth/me', { token, body: payload });
            assert.equal(res.status, 400);
            assert.equal(res.data.success, false);
        }

        const persisted = await User.findById(user.id);
        assert.equal(persisted.name, 'Meera Nair');
        assert.equal(persisted.email, 'meera.me@example.com');
        assert.equal(persisted.authProvider, 'local');
    });

    it('rejects empty/invalid name and invalid phone values on PATCH /api/auth/me', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Kabir Verma',
            email: 'kabir.me@example.com',
            phone: '9876543210'
        });

        const invalidPayloads = [
            { name: '' },
            { name: '   ' },
            { name: 'A' },
            { name: 'X'.repeat(81) },
            { name: 12345 },
            { phone: '12345' },
            { phone: 'abcdefghij' },
            { phone: '+++++++' },
            { phone: '9876543210123456' },
            { phone: null },
            { phone: 9876543210 }
        ];

        for (const payload of invalidPayloads) {
            const res = await requestJson('PATCH', '/api/auth/me', { token, body: payload });
            assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}`);
            assert.equal(res.data.success, false);
        }

        const persisted = await User.findById(user.id);
        assert.equal(persisted.name, 'Kabir Verma');
        assert.equal(persisted.phone, '9876543210');
    });

    it('isolates profile updates strictly to the authenticated user and rejects target user IDs in body', async () => {
        const userA = await createAndLoginLocalUser({
            name: 'User One',
            email: 'user1.me@example.com',
            phone: '9876543210'
        });
        const userB = await createAndLoginLocalUser({
            name: 'User Two',
            email: 'user2.me@example.com',
            phone: '9123456789'
        });

        const spoofIdRes = await requestJson('PATCH', '/api/auth/me', {
            token: userA.token,
            body: {
                id: String(userB.user.id),
                name: 'Hijacked Name'
            }
        });
        assert.equal(spoofIdRes.status, 400);
        assert.equal(spoofIdRes.data.success, false);

        const spoofMongoIdRes = await requestJson('PATCH', '/api/auth/me', {
            token: userA.token,
            body: {
                _id: String(userB.user.id),
                name: 'Hijacked Name'
            }
        });
        assert.equal(spoofMongoIdRes.status, 400);
        assert.equal(spoofMongoIdRes.data.success, false);

        const ownUpdateRes = await requestJson('PATCH', '/api/auth/me', {
            token: userA.token,
            body: {
                name: 'User One Updated'
            }
        });
        assert.equal(ownUpdateRes.status, 200);
        assert.equal(ownUpdateRes.data.user.id, String(userA.user.id));
        assert.equal(ownUpdateRes.data.user.name, 'User One Updated');

        const persistedUserB = await User.findById(userB.user.id);
        assert.equal(persistedUserB.name, 'User Two');
        assert.equal(persistedUserB.phone, '9123456789');
    });

    it('rejects unauthenticated requests to POST /api/auth/change-password with 401', async () => {
        const noTokenRes = await requestJson('POST', '/api/auth/change-password', {
            body: {
                currentPassword: 'Password123!',
                newPassword: 'NewPassword456!',
                confirmPassword: 'NewPassword456!'
            }
        });
        assert.equal(noTokenRes.status, 401);
        assert.equal(noTokenRes.data.success, false);

        const badTokenRes = await requestJson('POST', '/api/auth/change-password', {
            token: 'invalid.jwt.token',
            body: {
                currentPassword: 'Password123!',
                newPassword: 'NewPassword456!',
                confirmPassword: 'NewPassword456!'
            }
        });
        assert.equal(badTokenRes.status, 401);
        assert.equal(badTokenRes.data.success, false);
    });

    it('changes password for authenticated local user, hashes with bcrypt, and never returns password', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Aarav Patel',
            email: 'aarav.pw@example.com',
            password: 'OldPassword123!'
        });

        const beforeUser = await User.findById(user.id).select('+password');
        const oldHash = beforeUser.password;

        const changeRes = await requestJson('POST', '/api/auth/change-password', {
            token,
            body: {
                currentPassword: 'OldPassword123!',
                newPassword: 'NewPassword456!',
                confirmPassword: 'NewPassword456!'
            }
        });

        assert.equal(changeRes.status, 200);
        assert.equal(changeRes.data.success, true);
        assert.equal(changeRes.data.message, 'Password updated successfully.');
        assert.equal(changeRes.data.password, undefined);
        assert.equal(changeRes.data.user, undefined);

        const afterUser = await User.findById(user.id).select('+password');
        assert.notEqual(afterUser.password, oldHash);
        assert.notEqual(afterUser.password, 'NewPassword456!');
        assert.equal(await bcrypt.compare('NewPassword456!', afterUser.password), true);
        assert.equal(await bcrypt.compare('OldPassword123!', afterUser.password), false);

        const oldLoginRes = await postJson('/api/auth/login', {
            email: 'aarav.pw@example.com',
            password: 'OldPassword123!'
        });
        assert.equal(oldLoginRes.status, 401);

        const newLoginRes = await postJson('/api/auth/login', {
            email: 'aarav.pw@example.com',
            password: 'NewPassword456!'
        });
        assert.equal(newLoginRes.status, 200);
        assert.equal(newLoginRes.data.success, true);

        // Existing JWT session remains valid after password change
        const meRes = await requestJson('GET', '/api/auth/me', { token });
        assert.equal(meRes.status, 200);
    });

    it('rejects incorrect current password, mismatch, weak password, and same password without changing hash', async () => {
        const { token, user } = await createAndLoginLocalUser({
            name: 'Diya Sen',
            email: 'diya.pw@example.com',
            password: 'CurrentPassword123'
        });

        const beforeUser = await User.findById(user.id).select('+password');
        const originalHash = beforeUser.password;

        const wrongCurrentRes = await requestJson('POST', '/api/auth/change-password', {
            token,
            body: {
                currentPassword: 'WrongPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            }
        });
        assert.equal(wrongCurrentRes.status, 400);
        assert.equal(wrongCurrentRes.data.success, false);
        assert.match(wrongCurrentRes.data.message, /incorrect/i);

        const mismatchRes = await requestJson('POST', '/api/auth/change-password', {
            token,
            body: {
                currentPassword: 'CurrentPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'DifferentPassword789'
            }
        });
        assert.equal(mismatchRes.status, 400);
        assert.equal(mismatchRes.data.success, false);
        assert.match(mismatchRes.data.message, /match/i);

        const weakRes = await requestJson('POST', '/api/auth/change-password', {
            token,
            body: {
                currentPassword: 'CurrentPassword123',
                newPassword: '12345',
                confirmPassword: '12345'
            }
        });
        assert.equal(weakRes.status, 400);
        assert.equal(weakRes.data.success, false);
        assert.match(weakRes.data.message, /at least 6/i);

        const samePasswordRes = await requestJson('POST', '/api/auth/change-password', {
            token,
            body: {
                currentPassword: 'CurrentPassword123',
                newPassword: 'CurrentPassword123',
                confirmPassword: 'CurrentPassword123'
            }
        });
        assert.equal(samePasswordRes.status, 400);
        assert.equal(samePasswordRes.data.success, false);
        assert.match(samePasswordRes.data.message, /different/i);

        const afterUser = await User.findById(user.id).select('+password');
        assert.equal(afterUser.password, originalHash);
    });

    it('returns a safe message for Google-only accounts without creating a password or breaking Google login', async () => {
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-pw-only',
                email: 'google.only@example.com',
                email_verified: true,
                name: 'Google Only User'
            })
        });

        const googleLoginRes = await postJson('/api/auth/google', {
            credential: 'valid-google-token'
        });
        assert.equal(googleLoginRes.status, 200);

        const changeRes = await requestJson('POST', '/api/auth/change-password', {
            token: googleLoginRes.data.token,
            body: {
                currentPassword: 'SomePassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            }
        });
        assert.equal(changeRes.status, 400);
        assert.equal(changeRes.data.success, false);
        assert.equal(changeRes.data.code, 'PASSWORD_NOT_SET');
        assert.match(changeRes.data.message, /does not currently have a password/i);

        const persisted = await User.findById(googleLoginRes.data.user.id).select('+password');
        assert.equal(persisted.password, undefined);
        assert.equal(persisted.authProvider, 'google');

        const secondGoogleLogin = await postJson('/api/auth/google', {
            credential: 'valid-google-token'
        });
        assert.equal(secondGoogleLogin.status, 200);
        assert.equal(secondGoogleLogin.data.success, true);
    });

    it('rejects body user IDs and leaves other users passwords untouched', async () => {
        const userA = await createAndLoginLocalUser({
            name: 'User Alpha',
            email: 'alpha.pw@example.com',
            password: 'AlphaPassword123'
        });
        const userB = await createAndLoginLocalUser({
            name: 'User Beta',
            email: 'beta.pw@example.com',
            password: 'BetaPassword123'
        });

        const beforeB = await User.findById(userB.user.id).select('+password');
        const originalHashB = beforeB.password;

        const spoofRes = await requestJson('POST', '/api/auth/change-password', {
            token: userA.token,
            body: {
                userId: String(userB.user.id),
                currentPassword: 'AlphaPassword123',
                newPassword: 'AlphaPassword456',
                confirmPassword: 'AlphaPassword456'
            }
        });
        assert.equal(spoofRes.status, 400);
        assert.equal(spoofRes.data.success, false);

        const validRes = await requestJson('POST', '/api/auth/change-password', {
            token: userA.token,
            body: {
                currentPassword: 'AlphaPassword123',
                newPassword: 'AlphaPassword456',
                confirmPassword: 'AlphaPassword456'
            }
        });
        assert.equal(validRes.status, 200);

        const afterB = await User.findById(userB.user.id).select('+password');
        assert.equal(afterB.password, originalHashB);
        assert.equal(await bcrypt.compare('BetaPassword123', afterB.password), true);
    });
});
