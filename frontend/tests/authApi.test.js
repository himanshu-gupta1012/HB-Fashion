import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    authenticateWithGoogle,
    buildSafeAuthUser,
    changeCurrentPassword,
    fetchCurrentUser,
    postAuth,
    requestPasswordReset,
    resetPasswordWithToken,
    updateCurrentUser
} from '../src/utils/authApi.js';

const originalFetch = globalThis.fetch;
const originalSessionStorage = globalThis.sessionStorage;

const createMockSessionStorage = (initial = {}) => {
    const store = new Map(Object.entries(initial));
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
};

describe('authApi and Google authentication helpers', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('normalizes safe auth user objects', () => {
        assert.equal(buildSafeAuthUser(null), null);
        assert.equal(buildSafeAuthUser([]), null);
        assert.deepEqual(
            buildSafeAuthUser({ _id: 'u1', name: 'Aria', email: 'aria@example.com' }),
            { id: 'u1', name: 'Aria', email: 'aria@example.com', phone: '' }
        );
    });

    it('rejects missing or empty Google credentials before calling fetch', async () => {
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(() => authenticateWithGoogle(''), {
            message: 'Google sign-in did not return valid credentials. Please try again.'
        });
        await assert.rejects(() => authenticateWithGoogle('   '), {
            message: 'Google sign-in did not return valid credentials. Please try again.'
        });
        assert.equal(called, false);
    });

    it('posts Google credential to /api/auth/google and returns sanitized session data', async () => {
        let capturedUrl = '';
        let capturedMethod = '';
        let capturedBody = null;

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedMethod = init?.method;
            capturedBody = JSON.parse(init?.body || '{}');

            return new Response(
                JSON.stringify({
                    success: true,
                    token: '  app-jwt-token  ',
                    user: {
                        id: 'user-123',
                        name: 'Priya Sharma',
                        email: 'priya@example.com'
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const result = await authenticateWithGoogle('  google-id-token  ');
        assert.ok(capturedUrl.endsWith('/api/auth/google'));
        assert.equal(capturedMethod, 'POST');
        assert.deepEqual(capturedBody, { credential: 'google-id-token' });
        assert.deepEqual(result, {
            token: 'app-jwt-token',
            user: {
                id: 'user-123',
                name: 'Priya Sharma',
                email: 'priya@example.com',
                phone: ''
            }
        });
    });

    it('normalizes invalid server payloads, API error messages, and network failures', async () => {
        globalThis.fetch = async () =>
            new Response(JSON.stringify({ success: true, user: { id: 'u1' } }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });

        await assert.rejects(() => authenticateWithGoogle('valid-cred'), {
            message: 'Invalid login response from server.'
        });

        globalThis.fetch = async () =>
            new Response(JSON.stringify({ success: false, message: 'Google account verification failed' }), {
                status: 401,
                headers: { 'Content-Type': 'application/json' }
            });

        await assert.rejects(() => authenticateWithGoogle('valid-cred'), {
            message: 'Google account verification failed'
        });

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => postAuth('signup', { email: 'a@b.com' }), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });
});

describe('authApi profile endpoints (fetchCurrentUser & updateCurrentUser)', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
        if (originalSessionStorage === undefined) {
            delete globalThis.sessionStorage;
        } else {
            globalThis.sessionStorage = originalSessionStorage;
        }
    });

    it('rejects fetchCurrentUser and updateCurrentUser with 401 when no token is available', async () => {
        delete globalThis.sessionStorage;
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(() => fetchCurrentUser(), (err) => {
            assert.equal(err.status, 401);
            assert.equal(err.message, 'Please log in to view your profile.');
            return true;
        });

        await assert.rejects(() => updateCurrentUser({ name: 'Aria' }), (err) => {
            assert.equal(err.status, 401);
            assert.equal(err.message, 'Please log in to update your profile.');
            return true;
        });

        assert.equal(called, false);
    });

    it('fetches GET /api/auth/me using sessionStorage token or explicit token and sanitizes user', async () => {
        globalThis.sessionStorage = createMockSessionStorage({
            token: '  stored-jwt-token  '
        });

        let capturedUrl = '';
        let capturedInit = null;

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    user: {
                        _id: 'u-501',
                        name: 'Aria Style',
                        email: 'aria@example.com',
                        phone: '9876543210',
                        authProvider: 'google'
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const result = await fetchCurrentUser();
        assert.ok(capturedUrl.endsWith('/api/auth/me'));
        assert.equal(capturedInit.method, 'GET');
        assert.equal(capturedInit.headers.Authorization, 'Bearer stored-jwt-token');
        assert.deepEqual(result.user, {
            id: 'u-501',
            name: 'Aria Style',
            email: 'aria@example.com',
            phone: '9876543210',
            authProvider: 'google'
        });
    });

    it('sends PATCH /api/auth/me with Bearer token and returns updated sanitized user', async () => {
        let capturedUrl = '';
        let capturedInit = null;

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    message: 'Profile updated successfully.',
                    user: {
                        id: 'u-502',
                        name: 'Aria Updated',
                        email: 'aria@example.com',
                        phone: '+91 9876543210',
                        authProvider: 'local'
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const result = await updateCurrentUser(
            { name: 'Aria Updated', phone: '+91 9876543210' },
            'explicit-jwt-token'
        );

        assert.ok(capturedUrl.endsWith('/api/auth/me'));
        assert.equal(capturedInit.method, 'PATCH');
        assert.equal(capturedInit.headers['Content-Type'], 'application/json');
        assert.equal(capturedInit.headers.Authorization, 'Bearer explicit-jwt-token');
        assert.deepEqual(JSON.parse(capturedInit.body), {
            name: 'Aria Updated',
            phone: '+91 9876543210'
        });
        assert.deepEqual(result.user, {
            id: 'u-502',
            name: 'Aria Updated',
            email: 'aria@example.com',
            phone: '+91 9876543210',
            authProvider: 'local'
        });
    });

    it('preserves HTTP error status codes and normalizes network errors for profile requests', async () => {
        globalThis.fetch = async () =>
            new Response(
                JSON.stringify({ success: false, message: 'Email address cannot be modified.' }),
                { status: 400, headers: { 'Content-Type': 'application/json' } }
            );

        await assert.rejects(
            () => updateCurrentUser({ email: 'new@example.com' }, 'jwt-token'),
            (err) => {
                assert.equal(err.status, 400);
                assert.equal(err.message, 'Email address cannot be modified.');
                return true;
            }
        );

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => fetchCurrentUser('jwt-token'), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });

    it('rejects missing token/payload and sends POST /api/auth/change-password with Bearer token', async () => {
        delete globalThis.sessionStorage;
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(
            () =>
                changeCurrentPassword({
                    currentPassword: 'OldPassword123',
                    newPassword: 'NewPassword456',
                    confirmPassword: 'NewPassword456'
                }),
            (err) => {
                assert.equal(err.status, 401);
                return true;
            }
        );

        await assert.rejects(() => changeCurrentPassword(null, 'jwt-token'), (err) => {
            assert.equal(err.status, 400);
            return true;
        });
        assert.equal(called, false);

        let capturedUrl = '';
        let capturedInit = null;
        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    message: 'Password updated successfully.'
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const res = await changeCurrentPassword(
            {
                currentPassword: 'OldPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            },
            'jwt-token'
        );

        assert.ok(capturedUrl.endsWith('/api/auth/change-password'));
        assert.equal(capturedInit.method, 'POST');
        assert.equal(capturedInit.headers.Authorization, 'Bearer jwt-token');
        assert.equal(capturedInit.headers['Content-Type'], 'application/json');
        assert.equal(res.success, true);
        assert.equal(res.message, 'Password updated successfully.');
    });

    it('validates and sends forgot-password and reset-password requests', async () => {
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(() => requestPasswordReset('   '), (err) => {
            assert.equal(err.status, 400);
            return true;
        });

        await assert.rejects(
            () =>
                resetPasswordWithToken({
                    token: '  ',
                    newPassword: 'NewPassword123',
                    confirmPassword: 'NewPassword123'
                }),
            (err) => {
                assert.equal(err.status, 400);
                return true;
            }
        );
        assert.equal(called, false);

        let capturedUrl = '';
        let capturedInit = null;
        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    message:
                        'If an account with that email exists, password reset instructions have been sent.'
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const forgotRes = await requestPasswordReset('  user@example.com  ');
        assert.ok(capturedUrl.endsWith('/api/auth/forgot-password'));
        assert.equal(capturedInit.method, 'POST');
        assert.deepEqual(JSON.parse(capturedInit.body), { email: 'user@example.com' });
        assert.equal(forgotRes.success, true);

        globalThis.fetch = async (url, init) => {
            capturedUrl = String(url);
            capturedInit = init;
            return new Response(
                JSON.stringify({
                    success: true,
                    message: 'Your password has been reset successfully.'
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const resetRes = await resetPasswordWithToken({
            token: '  raw-token-123  ',
            newPassword: 'NewPassword456',
            confirmPassword: 'NewPassword456'
        });
        assert.ok(capturedUrl.endsWith('/api/auth/reset-password'));
        assert.equal(capturedInit.method, 'POST');
        assert.deepEqual(JSON.parse(capturedInit.body), {
            token: 'raw-token-123',
            newPassword: 'NewPassword456',
            confirmPassword: 'NewPassword456'
        });
        assert.equal(resetRes.success, true);
    });
});
