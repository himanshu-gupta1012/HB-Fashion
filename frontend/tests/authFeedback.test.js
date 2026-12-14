import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    DEFAULT_FORGOT_PASSWORD_MESSAGE,
    DEFAULT_SIGNUP_SUCCESS_MESSAGE,
    formatAuthErrorMessage,
    submitForgotPasswordForm,
    submitResetPasswordForm,
    submitSignupForm,
    validateForgotPasswordEmail,
    validateResetPasswordFields,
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

    it('validates forgot-password and reset-password forms and preserves accessible UI conventions', async () => {
        assert.deepEqual(validateForgotPasswordEmail('not-an-email'), {
            valid: false,
            message: 'Please enter a valid email address.'
        });
        assert.deepEqual(validateForgotPasswordEmail('  user@example.com  '), {
            valid: true,
            email: 'user@example.com'
        });

        let forgotCalled = false;
        const invalidForgot = await submitForgotPasswordForm({
            email: '',
            requestPasswordResetImpl: async () => {
                forgotCalled = true;
                return {};
            }
        });
        assert.equal(invalidForgot.ok, false);
        assert.equal(forgotCalled, false);

        const okForgot = await submitForgotPasswordForm({
            email: 'user@example.com',
            requestPasswordResetImpl: async () => ({ success: true })
        });
        assert.equal(okForgot.ok, true);
        assert.equal(okForgot.message, DEFAULT_FORGOT_PASSWORD_MESSAGE);

        assert.equal(
            validateResetPasswordFields({ token: '', newPassword: 'Password123', confirmPassword: 'Password123' }).valid,
            false
        );
        assert.equal(
            validateResetPasswordFields({ token: 'tok', newPassword: '123', confirmPassword: '123' }).valid,
            false
        );
        assert.equal(
            validateResetPasswordFields({ token: 'tok', newPassword: 'Password123', confirmPassword: 'OtherPassword' }).valid,
            false
        );

        const okReset = await submitResetPasswordForm({
            token: 'valid-token',
            newPassword: 'Password123',
            confirmPassword: 'Password123',
            resetPasswordImpl: async (payload) => {
                assert.equal(payload.token, 'valid-token');
                return { success: true, message: 'Reset done.' };
            }
        });
        assert.deepEqual(okReset, { ok: true, kind: 'success', message: 'Reset done.' });

        const errReset = await submitResetPasswordForm({
            token: 'expired-token',
            newPassword: 'Password123',
            confirmPassword: 'Password123',
            resetPasswordImpl: async () => {
                throw new Error('Reset token is invalid or has expired.');
            }
        });
        assert.equal(errReset.ok, false);
        assert.equal(errReset.message, 'Reset token is invalid or has expired.');

        const forgotSource = fs.readFileSync(
            path.join(srcDir, 'Pages/FORGOT-PASSWORD/ForgotPassword.jsx'),
            'utf8'
        );
        const resetSource = fs.readFileSync(
            path.join(srcDir, 'Pages/RESET-PASSWORD/ResetPassword.jsx'),
            'utf8'
        );
        const loginSource = fs.readFileSync(path.join(srcDir, 'Pages/LOGIN/Login.jsx'), 'utf8');
        const appSource = fs.readFileSync(path.join(srcDir, 'App.jsx'), 'utf8');

        assert.match(forgotSource, /<label\s+htmlFor="forgot-email"/);
        assert.match(forgotSource, /id="forgot-email"/);
        assert.match(forgotSource, /submittingRef\.current/);
        assert.match(forgotSource, /disabled=\{loading\}/);

        assert.match(resetSource, /<label\s+htmlFor="reset-new-password"/);
        assert.match(resetSource, /id="reset-new-password"/);
        assert.match(resetSource, /<label\s+htmlFor="reset-confirm-password"/);
        assert.match(resetSource, /id="reset-confirm-password"/);
        assert.match(resetSource, /submittingRef\.current/);
        assert.match(resetSource, /navigate\('\/reset-password',\s*\{\s*replace:\s*true/);

        assert.match(loginSource, /to="\/forgot-password"/);
        assert.match(appSource, /path="\/forgot-password"/);
        assert.match(appSource, /path="\/reset-password"/);
    });
});
