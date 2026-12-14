import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DEFAULT_SIGNUP_SUCCESS_MESSAGE,
    formatAuthErrorMessage,
    submitSignupForm,
    validateSignupFields
} from '../src/utils/authFeedback.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');

describe('Signup UX inline feedback and validation', () => {
    it('validates required fields and password confirmation before calling API', async () => {
        let called = false;
        const postAuthImpl = async () => {
            called = true;
            return {};
        };

        const missingRes = await submitSignupForm({
            formData: { name: '   ', email: 'user@example.com', password: 'secret', confirmPassword: 'secret' },
            postAuthImpl
        });
        assert.equal(missingRes.ok, false);
        assert.equal(missingRes.kind, 'error');
        assert.equal(missingRes.message, 'Name, email, and password are required.');
        assert.equal(called, false);

        const mismatchRes = await submitSignupForm({
            formData: {
                name: 'Ananya',
                email: 'ananya@example.com',
                phone: '9876543210',
                password: 'Password123',
                confirmPassword: 'Password999'
            },
            postAuthImpl
        });
        assert.equal(mismatchRes.ok, false);
        assert.equal(mismatchRes.kind, 'error');
        assert.equal(mismatchRes.message, 'Passwords do not match!');
        assert.equal(called, false);
    });

    it('returns accessible inline success feedback on successful signup without blocking alerts', async () => {
        let receivedEndpoint = '';
        let receivedPayload = null;

        const result = await submitSignupForm({
            formData: {
                name: '  Aarav Sharma  ',
                email: '  aarav@example.com  ',
                phone: '  9876543210  ',
                password: 'Password123!',
                confirmPassword: 'Password123!'
            },
            postAuthImpl: async (endpoint, payload) => {
                receivedEndpoint = endpoint;
                receivedPayload = payload;
                return { success: true, message: 'User registered successfully' };
            }
        });

        assert.equal(receivedEndpoint, 'signup');
        assert.deepEqual(receivedPayload, {
            name: 'Aarav Sharma',
            email: 'aarav@example.com',
            phone: '9876543210',
            password: 'Password123!'
        });
        assert.equal(result.ok, true);
        assert.equal(result.kind, 'success');
        assert.match(result.message, /User registered successfully/);
        assert.match(result.loginNotice, /Please sign in/);

        const fallbackResult = await submitSignupForm({
            formData: {
                name: 'Aarav',
                email: 'aarav@example.com',
                phone: '',
                password: 'Password123!',
                confirmPassword: 'Password123!'
            },
            postAuthImpl: async () => ({ success: true })
        });
        assert.equal(fallbackResult.ok, true);
        assert.equal(fallbackResult.message, DEFAULT_SIGNUP_SUCCESS_MESSAGE);
    });

    it('formats backend validation errors and network failures cleanly', async () => {
        const apiErrorResult = await submitSignupForm({
            formData: {
                name: 'Aarav',
                email: 'aarav@example.com',
                phone: '9876543210',
                password: 'Password123!',
                confirmPassword: 'Password123!'
            },
            postAuthImpl: async () => {
                throw new Error('An account with this email already exists');
            }
        });

        assert.equal(apiErrorResult.ok, false);
        assert.equal(apiErrorResult.kind, 'error');
        assert.equal(apiErrorResult.message, 'An account with this email already exists');

        assert.match(
            formatAuthErrorMessage(new TypeError('Failed to fetch')),
            /Unable to connect to the server/
        );
        assert.equal(formatAuthErrorMessage(null, 'Fallback error'), 'Fallback error');
        assert.equal(validateSignupFields({}).valid, false);
    });

    it('removes all blocking alert() calls and uses accessible ARIA live regions in Signup.jsx and Login.jsx', () => {
        const signupSource = fs.readFileSync(path.join(srcDir, 'Pages/SIGNUP/Signup.jsx'), 'utf8');
        const loginSource = fs.readFileSync(path.join(srcDir, 'Pages/LOGIN/Login.jsx'), 'utf8');

        assert.doesNotMatch(signupSource, /\balert\s*\(/);
        assert.doesNotMatch(loginSource, /\balert\s*\(/);

        assert.match(signupSource, /role=\{feedback\.kind === 'error' \? 'alert' : 'status'\}/);
        assert.match(signupSource, /aria-live=\{feedback\.kind === 'error' \? 'assertive' : 'polite'\}/);
        assert.match(signupSource, /submittingRef\.current/);
        assert.match(signupSource, /disabled=\{isFormBusy\}/);

        assert.match(loginSource, /role="status"/);
        assert.match(loginSource, /role="alert"/);
    });
});
