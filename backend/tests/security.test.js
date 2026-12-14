import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { resolveTrustProxySetting } from '../src/middleware/securityMiddleware.js';

const startTestServer = async (appInstance) =>
    new Promise((resolve) => {
        const server = appInstance.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });

const closeTestServer = async (server) => {
    if (!server) return;
    await new Promise((resolve) => server.close(resolve));
};

describe('Backend Security Hardening (Helmet, Rate Limiting, Trust Proxy, Body Limits)', () => {
    const activeServers = [];

    afterEach(async () => {
        while (activeServers.length > 0) {
            const srv = activeServers.pop();
            await closeTestServer(srv);
        }
    });

    it('applies Helmet HTTP security headers and removes X-Powered-By without breaking CORS', async () => {
        const appInstance = createApp();
        const { server, baseUrl } = await startTestServer(appInstance);
        activeServers.push(server);

        const response = await fetch(`${baseUrl}/api/health`, {
            headers: { Origin: 'http://localhost:5173' }
        });
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.success, true);

        assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
        assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
        assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
        assert.ok(response.headers.get('content-security-policy'));
        assert.equal(response.headers.get('x-powered-by'), null);
        assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    });

    it('resolves trust proxy safely and never blindly trusts arbitrary proxy headers', () => {
        assert.equal(resolveTrustProxySetting(undefined, 'development'), false);
        assert.equal(resolveTrustProxySetting(undefined, 'test'), false);
        assert.equal(resolveTrustProxySetting(undefined, 'production'), 1);

        // Explicitly rejects permissive `true`
        assert.equal(resolveTrustProxySetting('true', 'development'), false);
        assert.equal(resolveTrustProxySetting('true', 'production'), 1);
        assert.equal(resolveTrustProxySetting(true, 'production'), 1);

        assert.equal(resolveTrustProxySetting('false', 'production'), false);
        assert.equal(resolveTrustProxySetting('0', 'production'), false);
        assert.equal(resolveTrustProxySetting('1', 'development'), 1);
        assert.equal(resolveTrustProxySetting('2', 'production'), 2);
        assert.equal(resolveTrustProxySetting('loopback', 'production'), 'loopback');
        assert.deepEqual(resolveTrustProxySetting('10.0.0.1, 10.0.0.2', 'production'), [
            '10.0.0.1',
            '10.0.0.2'
        ]);
    });

    it('enforces independent JSON rate limits on /api/auth/*, /api/contact, and /api/orders', async () => {
        const appInstance = createApp({
            trustProxy: false,
            rateLimits: {
                auth: { limit: 3, windowMs: 60_000 },
                contact: { limit: 2, windowMs: 60_000 },
                orders: { limit: 3, windowMs: 60_000 }
            }
        });
        const { server, baseUrl } = await startTestServer(appInstance);
        activeServers.push(server);

        // /api/auth/* allows 3 requests, blocks 4th with 429 JSON
        for (let i = 0; i < 3; i += 1) {
            const res = await fetch(`${baseUrl}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            assert.notEqual(res.status, 429);
            assert.equal(res.headers.get('ratelimit-limit'), '3');
            assert.equal(res.headers.get('x-ratelimit-limit'), null);
        }

        const authBlocked = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        const authBlockedData = await authBlocked.json();
        assert.equal(authBlocked.status, 429);
        assert.equal(authBlockedData.success, false);
        assert.equal(authBlockedData.code, 'RATE_LIMIT_EXCEEDED');
        assert.ok(authBlockedData.message);

        // /api/contact still has its own independent quota (2 allowed, 3rd blocked)
        for (let i = 0; i < 2; i += 1) {
            const res = await fetch(`${baseUrl}/api/contact`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            assert.notEqual(res.status, 429);
            assert.equal(res.headers.get('ratelimit-limit'), '2');
        }

        const contactBlocked = await fetch(`${baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        const contactBlockedData = await contactBlocked.json();
        assert.equal(contactBlocked.status, 429);
        assert.equal(contactBlockedData.success, false);
        assert.equal(contactBlockedData.code, 'RATE_LIMIT_EXCEEDED');

        // /api/orders still has its own independent quota (3 allowed, 4th blocked)
        for (let i = 0; i < 3; i += 1) {
            const res = await fetch(`${baseUrl}/api/orders/my`);
            assert.notEqual(res.status, 429);
            assert.equal(res.headers.get('ratelimit-limit'), '3');
        }

        const ordersBlocked = await fetch(`${baseUrl}/api/orders/my`);
        const ordersBlockedData = await ordersBlocked.json();
        assert.equal(ordersBlocked.status, 429);
        assert.equal(ordersBlockedData.success, false);
        assert.equal(ordersBlockedData.code, 'RATE_LIMIT_EXCEEDED');

        // /api/health remains unaffected by auth/contact/order rate limiters
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthRes.status, 200);
    });

    it('prevents X-Forwarded-For spoofing when trust proxy is disabled and isolates single-hop proxy clients when trust proxy is 1', async () => {
        // 1. Direct connection (trustProxy: false): spoofed X-Forwarded-For headers share socket IP bucket
        const directApp = createApp({
            trustProxy: false,
            rateLimits: { contact: { limit: 2, windowMs: 60_000 } }
        });
        const directSrv = await startTestServer(directApp);
        activeServers.push(directSrv.server);

        const spoof1 = await fetch(`${directSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.1' },
            body: JSON.stringify({})
        });
        const spoof2 = await fetch(`${directSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.2' },
            body: JSON.stringify({})
        });
        const spoof3 = await fetch(`${directSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.3' },
            body: JSON.stringify({})
        });

        assert.notEqual(spoof1.status, 429);
        assert.notEqual(spoof2.status, 429);
        assert.equal(spoof3.status, 429);

        // 2. Single reverse proxy hop (trustProxy: 1): only rightmost proxy-added IP identifies client
        const proxiedApp = createApp({
            trustProxy: 1,
            rateLimits: { contact: { limit: 2, windowMs: 60_000 } }
        });
        const proxiedSrv = await startTestServer(proxiedApp);
        activeServers.push(proxiedSrv.server);

        // Client A sends two requests (second one even tries spoofing an earlier hop on the left)
        const clientA1 = await fetch(`${proxiedSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
            body: JSON.stringify({})
        });
        const clientA2 = await fetch(`${proxiedSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': '1.2.3.4, 198.51.100.10'
            },
            body: JSON.stringify({})
        });
        const clientA3 = await fetch(`${proxiedSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': '5.6.7.8, 198.51.100.10'
            },
            body: JSON.stringify({})
        });

        assert.notEqual(clientA1.status, 429);
        assert.notEqual(clientA2.status, 429);
        assert.equal(clientA3.status, 429);

        // Client B from a different IP behind the same proxy is unaffected
        const clientB1 = await fetch(`${proxiedSrv.baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.20' },
            body: JSON.stringify({})
        });
        assert.notEqual(clientB1.status, 429);
    });

    it('enforces explicit JSON (1mb) and URL-encoded (100kb) payload size limits', async () => {
        const appInstance = createApp();
        const { server, baseUrl } = await startTestServer(appInstance);
        activeServers.push(server);

        const oversizedUrlEncoded = `message=${'a'.repeat(110 * 1024)}`;
        const urlRes = await fetch(`${baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: oversizedUrlEncoded
        });
        const urlData = await urlRes.json();
        assert.equal(urlRes.status, 413);
        assert.equal(urlData.success, false);

        const oversizedJson = JSON.stringify({ message: 'b'.repeat(1100 * 1024) });
        const jsonRes = await fetch(`${baseUrl}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: oversizedJson
        });
        const jsonData = await jsonRes.json();
        assert.equal(jsonRes.status, 413);
        assert.equal(jsonData.success, false);
    });
});
