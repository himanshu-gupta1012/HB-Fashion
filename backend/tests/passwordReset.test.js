import 'dotenv/config';
import crypto from 'node:crypto';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';

const baseMongoUri = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/hb-fashion';
const testMongoUri = baseMongoUri.replace(
    /\/([^/?]+)(\?.*)?$/,
    '/hb-fashion-password-reset-test$2'
);
const originalFrontendUrl = process.env.FRONTEND_URL;
const originalJwtSecret = process.env.JWT_SECRET;
const originalGoogleClientId = process.env.GOOGLE_CLIENT_ID;
const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;

let appInstance;
let server;
let baseUrl;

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

const createLocalUser = async ({
    name = 'Aarav Shopper',
    email = 'aarav.reset@example.com',
    password = 'InitialPassword123!'
} = {}) => {
    const signupRes = await requestJson('POST', '/api/auth/signup', {
        body: { name, email, phone: '9876543210', password }
    });
    assert.equal(signupRes.status, 201);
    return signupRes.data.user;
};

const extractTokenFromResetEmail = (emailPayload) => {
    const match = String(emailPayload?.text || '').match(/token=([a-f0-9]+)/i);
    return match ? match[1] : '';
};

describe('Forgot Password & Reset Password API', () => {
    before(async () => {
        process.env.FRONTEND_URL = 'http://localhost:5173';
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-password-reset-tests';
        process.env.GOOGLE_CLIENT_ID =
            originalGoogleClientId || 'test-google-client-id.apps.googleusercontent.com';

        await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 5000 });
        await User.syncIndexes();

        appInstance = createApp({
            rateLimits: {
                auth: { limit: 200, windowMs: 60_000 },
                passwordReset: { limit: 200, windowMs: 60_000 }
            }
        });

        await new Promise((resolve) => {
            server = appInstance.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    beforeEach(async () => {
        process.env.FRONTEND_URL = 'http://localhost:5173';
        process.env.JWT_SECRET =
            originalJwtSecret || 'test-jwt-secret-for-password-reset-tests';
        process.env.GOOGLE_CLIENT_ID =
            originalGoogleClientId || 'test-google-client-id.apps.googleusercontent.com';
        OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
        delete appInstance.locals.sendEmail;
        await User.deleteMany({});
    });

    after(async () => {
        process.env.FRONTEND_URL = originalFrontendUrl;
        process.env.JWT_SECRET = originalJwtSecret;
        process.env.GOOGLE_CLIENT_ID = originalGoogleClientId;
        OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
        delete appInstance.locals.sendEmail;
        await User.deleteMany({});
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('returns identical generic responses for existing and nonexistent emails without exposing tokens', async () => {
        await createLocalUser({ email: 'registered@example.com' });

        let sentEmails = [];
        appInstance.locals.sendEmail = async (payload) => {
            sentEmails.push(payload);
            return { success: true, messageId: '<test-msg-1>' };
        };

        const existingRes = await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: '  REGISTERED@example.com  ' }
        });
        const nonexistentRes = await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'nonexistent@example.com' }
        });

        assert.equal(existingRes.status, 200);
        assert.equal(nonexistentRes.status, 200);
        assert.deepEqual(existingRes.data, nonexistentRes.data);
        assert.equal(
            existingRes.data.message,
            'If an account with that email exists, password reset instructions have been sent.'
        );
        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, 'registered@example.com');
        assert.equal(existingRes.data.token, undefined);
        assert.equal(existingRes.data.resetToken, undefined);
    });

    it('generates cryptographically random tokens, stores only SHA-256 hash, uses validated FRONTEND_URL, and hides fields from profile API', async () => {
        process.env.FRONTEND_URL = 'https://shop.hb-fashion.example.com/some/path?ignored=1';
        const user = await createLocalUser({ email: 'crypto.check@example.com' });

        const capturedEmails = [];
        appInstance.locals.sendEmail = async (payload) => {
            capturedEmails.push(payload);
            return { success: true, messageId: '<msg-crypto>' };
        };

        // Rejects user-supplied redirectUrl
        const spoofRedirectRes = await requestJson('POST', '/api/auth/forgot-password', {
            body: {
                email: 'crypto.check@example.com',
                redirectUrl: 'https://evil.attacker.com/steal'
            }
        });
        assert.equal(spoofRedirectRes.status, 400);

        await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'crypto.check@example.com' }
        });
        await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'crypto.check@example.com' }
        });

        assert.equal(capturedEmails.length, 2);
        const rawToken1 = extractTokenFromResetEmail(capturedEmails[0]);
        const rawToken2 = extractTokenFromResetEmail(capturedEmails[1]);

        assert.match(rawToken1, /^[a-f0-9]{64}$/);
        assert.match(rawToken2, /^[a-f0-9]{64}$/);
        assert.notEqual(rawToken1, rawToken2);
        assert.ok(
            capturedEmails[1].html.includes(
                `https://shop.hb-fashion.example.com/reset-password?token=${rawToken2}`
            )
        );
        assert.equal(capturedEmails[1].html.includes('/some/path'), false);

        const expectedHash = crypto.createHash('sha256').update(rawToken2).digest('hex');
        const dbUser = await User.findById(user.id).select(
            '+resetPasswordToken +resetPasswordExpires'
        );
        assert.equal(dbUser.resetPasswordToken, expectedHash);
        assert.notEqual(dbUser.resetPasswordToken, rawToken2);
        const ttlMs = dbUser.resetPasswordExpires.getTime() - Date.now();
        assert.ok(ttlMs > 10 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 5000);

        // Profile API never returns reset token fields
        const loginRes = await requestJson('POST', '/api/auth/login', {
            body: { email: 'crypto.check@example.com', password: 'InitialPassword123!' }
        });
        const meRes = await requestJson('GET', '/api/auth/me', { token: loginRes.data.token });
        assert.equal(meRes.status, 200);
        assert.equal('resetPasswordToken' in meRes.data.user, false);
        assert.equal('resetPasswordExpires' in meRes.data.user, false);
    });

    it('resets password with valid token, updates bcrypt hash, invalidates token, and rejects reuse', async () => {
        const user = await createLocalUser({
            email: 'reset.success@example.com',
            password: 'OldPassword123!'
        });

        let sentEmail = null;
        appInstance.locals.sendEmail = async (payload) => {
            sentEmail = payload;
            return { success: true, messageId: '<msg-reset>' };
        };

        await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'reset.success@example.com' }
        });

        const rawToken = extractTokenFromResetEmail(sentEmail);
        assert.ok(rawToken);

        const beforeUser = await User.findById(user.id).select('+password');
        const oldHash = beforeUser.password;

        const resetRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: rawToken,
                newPassword: 'BrandNewPassword456!',
                confirmPassword: 'BrandNewPassword456!'
            }
        });

        assert.equal(resetRes.status, 200);
        assert.equal(resetRes.data.success, true);
        assert.equal(resetRes.data.password, undefined);
        assert.equal(resetRes.data.user, undefined);

        const afterUser = await User.findById(user.id).select(
            '+password +resetPasswordToken +resetPasswordExpires'
        );
        assert.notEqual(afterUser.password, oldHash);
        assert.equal(await bcrypt.compare('BrandNewPassword456!', afterUser.password), true);
        assert.equal(afterUser.resetPasswordToken, undefined);
        assert.equal(afterUser.resetPasswordExpires, undefined);

        // Old password fails, new password succeeds
        const oldLogin = await requestJson('POST', '/api/auth/login', {
            body: { email: 'reset.success@example.com', password: 'OldPassword123!' }
        });
        assert.equal(oldLogin.status, 401);

        const newLogin = await requestJson('POST', '/api/auth/login', {
            body: { email: 'reset.success@example.com', password: 'BrandNewPassword456!' }
        });
        assert.equal(newLogin.status, 200);

        // Reusing the same token fails
        const reuseRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: rawToken,
                newPassword: 'AnotherPassword789!',
                confirmPassword: 'AnotherPassword789!'
            }
        });
        assert.equal(reuseRes.status, 400);
        assert.equal(reuseRes.data.success, false);
        assert.match(reuseRes.data.message, /invalid or has expired/i);
    });

    it('rejects expired, invalid, weak, and mismatched reset requests without changing password', async () => {
        const user = await createLocalUser({
            email: 'invalid.reset@example.com',
            password: 'OriginalPassword123!'
        });

        const beforeUser = await User.findById(user.id).select('+password');
        const originalHash = beforeUser.password;

        // Invalid token
        const invalidTokenRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: 'nonexistent-random-token',
                newPassword: 'NewPassword456!',
                confirmPassword: 'NewPassword456!'
            }
        });
        assert.equal(invalidTokenRes.status, 400);

        // Store an expired token directly
        const expiredRawToken = crypto.randomBytes(32).toString('hex');
        await User.updateOne(
            { _id: user.id },
            {
                $set: {
                    resetPasswordToken: crypto
                        .createHash('sha256')
                        .update(expiredRawToken)
                        .digest('hex'),
                    resetPasswordExpires: new Date(Date.now() - 60 * 1000)
                }
            }
        );

        const expiredRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: expiredRawToken,
                newPassword: 'NewPassword456!',
                confirmPassword: 'NewPassword456!'
            }
        });
        assert.equal(expiredRes.status, 400);
        assert.match(expiredRes.data.message, /invalid or has expired/i);

        // Store a valid token, then test weak and mismatched passwords
        const validRawToken = crypto.randomBytes(32).toString('hex');
        await User.updateOne(
            { _id: user.id },
            {
                $set: {
                    resetPasswordToken: crypto
                        .createHash('sha256')
                        .update(validRawToken)
                        .digest('hex'),
                    resetPasswordExpires: new Date(Date.now() + 10 * 60 * 1000)
                }
            }
        );

        const weakRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: validRawToken,
                newPassword: '123',
                confirmPassword: '123'
            }
        });
        assert.equal(weakRes.status, 400);
        assert.match(weakRes.data.message, /at least 6/i);

        const mismatchRes = await requestJson('POST', '/api/auth/reset-password', {
            body: {
                token: validRawToken,
                newPassword: 'NewPassword456!',
                confirmPassword: 'DifferentPassword789!'
            }
        });
        assert.equal(mismatchRes.status, 400);
        assert.match(mismatchRes.data.message, /match/i);

        const afterUser = await User.findById(user.id).select('+password');
        assert.equal(afterUser.password, originalHash);
    });

    it('handles email delivery failure safely and keeps Google-only accounts protected', async () => {
        const localUser = await createLocalUser({ email: 'smtp.fail@example.com' });

        appInstance.locals.sendEmail = async () => ({
            success: false,
            code: 'ECONNREFUSED',
            message: 'Unable to send email right now.'
        });

        const failDeliveryRes = await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'smtp.fail@example.com' }
        });
        assert.equal(failDeliveryRes.status, 200);
        assert.equal(
            failDeliveryRes.data.message,
            'If an account with that email exists, password reset instructions have been sent.'
        );

        const dbAfterEmailFail = await User.findById(localUser.id).select(
            '+resetPasswordToken +resetPasswordExpires'
        );
        assert.equal(dbAfterEmailFail.resetPasswordToken, undefined);
        assert.equal(dbAfterEmailFail.resetPasswordExpires, undefined);

        // Google-only user
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: 'google-sub-forgot-test',
                email: 'google.reset@example.com',
                email_verified: true,
                name: 'Google Reset User'
            })
        });

        const googleRes = await requestJson('POST', '/api/auth/google', {
            body: { credential: 'valid-google-token' }
        });
        assert.equal(googleRes.status, 200);

        let emailCalledForGoogle = false;
        appInstance.locals.sendEmail = async () => {
            emailCalledForGoogle = true;
            return { success: true };
        };

        const googleForgotRes = await requestJson('POST', '/api/auth/forgot-password', {
            body: { email: 'google.reset@example.com' }
        });
        assert.equal(googleForgotRes.status, 200);
        assert.equal(
            googleForgotRes.data.message,
            'If an account with that email exists, password reset instructions have been sent.'
        );
        assert.equal(emailCalledForGoogle, false);

        const persistedGoogleUser = await User.findById(googleRes.data.user.id).select(
            '+password +resetPasswordToken +resetPasswordExpires'
        );
        assert.equal(persistedGoogleUser.password, undefined);
        assert.equal(persistedGoogleUser.resetPasswordToken, undefined);

        // Google login still works
        const googleRes2 = await requestJson('POST', '/api/auth/google', {
            body: { credential: 'valid-google-token' }
        });
        assert.equal(googleRes2.status, 200);
    });

    it('enforces passwordReset rate limiting on /api/auth/forgot-password and /api/auth/reset-password', async () => {
        const limitedApp = createApp({
            trustProxy: false,
            rateLimits: {
                auth: { limit: 100, windowMs: 60_000 },
                passwordReset: { limit: 2, windowMs: 60_000 }
            }
        });
        limitedApp.locals.sendEmail = async () => ({ success: true });

        let limitedServer;
        let limitedBaseUrl;
        await new Promise((resolve) => {
            limitedServer = limitedApp.listen(0, '127.0.0.1', () => {
                const { port } = limitedServer.address();
                limitedBaseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });

        try {
            for (let i = 0; i < 2; i += 1) {
                const res = await fetch(`${limitedBaseUrl}/api/auth/forgot-password`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: 'nobody@example.com' })
                });
                assert.equal(res.status, 200);
            }

            const blockedRes = await fetch(`${limitedBaseUrl}/api/auth/forgot-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: 'nobody@example.com' })
            });
            const blockedData = await blockedRes.json();
            assert.equal(blockedRes.status, 429);
            assert.equal(blockedData.success, false);
            assert.equal(blockedData.code, 'RATE_LIMIT_EXCEEDED');
        } finally {
            await new Promise((resolve) => limitedServer.close(resolve));
        }
    });
});
