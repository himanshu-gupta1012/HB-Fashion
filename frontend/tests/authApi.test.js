import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    authenticateWithGoogle,
    buildSafeAuthUser,
    postAuth
} from '../src/utils/authApi.js';

const originalFetch = globalThis.fetch;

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
