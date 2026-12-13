import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { submitContactMessage } from '../src/utils/contactApi.js';

const originalFetch = globalThis.fetch;

describe('contactApi submitContactMessage', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('trims payload fields, posts to /api/contact, and returns server response', async () => {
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
                    message: 'Thank you! Your message has been sent successfully.',
                    contactMessage: { id: 'c-1', status: 'new' }
                }),
                { status: 201, headers: { 'Content-Type': 'application/json' } }
            );
        };

        const data = await submitContactMessage({
            name: '  Aarav  ',
            email: '  aarav@example.com ',
            subject: '  Sizing Question ',
            message: '  Could you share the chest measurements for size M?  '
        });

        assert.ok(capturedUrl.endsWith('/api/contact'));
        assert.equal(capturedMethod, 'POST');
        assert.deepEqual(capturedBody, {
            name: 'Aarav',
            email: 'aarav@example.com',
            subject: 'Sizing Question',
            message: 'Could you share the chest measurements for size M?'
        });
        assert.equal(data.success, true);
    });

    it('preserves API error status and normalizes network errors', async () => {
        globalThis.fetch = async () =>
            new Response(JSON.stringify({ success: false, message: 'Message must be at least 10 characters' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' }
            });

        await assert.rejects(
            () =>
                submitContactMessage({
                    name: 'Aarav',
                    email: 'aarav@example.com',
                    subject: 'Hi',
                    message: 'Short'
                }),
            (err) => {
                assert.equal(err.status, 400);
                assert.equal(err.message, 'Message must be at least 10 characters');
                return true;
            }
        );

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(
            () =>
                submitContactMessage({
                    name: 'Aarav',
                    email: 'aarav@example.com',
                    subject: 'Order Help',
                    message: 'Checking delivery status for my order.'
                }),
            {
                message:
                    'Unable to connect to the server. Please make sure the backend is running and try again.'
            }
        );
    });
});
