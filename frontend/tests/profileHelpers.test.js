import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    clearStoredAuthSnapshot,
    getUserInitials,
    readStoredAuthSnapshot,
    submitChangePassword,
    submitProfileUpdate,
    updateStoredUserSnapshot,
    validateChangePasswordFields,
    validateProfileFields,
    writeStoredAuthSnapshot
} from '../src/utils/profileHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');

const createMockSessionStorage = (initial = {}) => {
    const store = new Map(Object.entries(initial));
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key)
    };
};

describe('Profile validation and update helpers', () => {
    it('validates and trims name and Indian phone conventions', () => {
        assert.deepEqual(validateProfileFields({ name: '   ', phone: '9876543210' }), {
            valid: false,
            message: 'Full name is required.'
        });

        assert.deepEqual(validateProfileFields({ name: 'A', phone: '9876543210' }), {
            valid: false,
            message: 'Full name must be between 2 and 80 characters.'
        });

        assert.deepEqual(validateProfileFields({ name: 'Ananya', phone: '12345' }), {
            valid: false,
            message: 'Please provide a valid phone number (7 to 15 digits).'
        });

        assert.deepEqual(validateProfileFields({ name: 'Ananya', phone: '+++++++' }), {
            valid: false,
            message: 'Please provide a valid phone number (7 to 15 digits).'
        });

        assert.deepEqual(
            validateProfileFields({ name: '  Ananya Rao  ', phone: '  +91 9876543210  ' }),
            {
                valid: true,
                payload: {
                    name: 'Ananya Rao',
                    phone: '+91 9876543210'
                }
            }
        );

        assert.deepEqual(validateProfileFields({ name: 'Aria Style', phone: '   ' }), {
            valid: true,
            payload: {
                name: 'Aria Style',
                phone: ''
            }
        });
    });

    it('submits valid profile updates, synchronizes user state, and handles API/401 errors', async () => {
        let calledApi = false;
        const invalidResult = await submitProfileUpdate({
            formData: { name: '', phone: '9876543210' },
            token: 'jwt-token',
            updateCurrentUserImpl: async () => {
                calledApi = true;
                return {};
            }
        });
        assert.equal(invalidResult.ok, false);
        assert.equal(invalidResult.kind, 'error');
        assert.equal(calledApi, false);

        let syncedUser = null;
        let capturedPayload = null;
        let capturedToken = null;
        const successResult = await submitProfileUpdate({
            formData: { name: '  Priya Kapoor  ', phone: '  9876543210  ' },
            token: 'jwt-token',
            updateCurrentUserImpl: async (payload, token) => {
                capturedPayload = payload;
                capturedToken = token;
                return {
                    success: true,
                    message: 'Profile updated successfully.',
                    user: {
                        id: 'u-1',
                        name: 'Priya Kapoor',
                        email: 'priya@example.com',
                        phone: '9876543210',
                        authProvider: 'local'
                    }
                };
            },
            updateUser: (user) => {
                syncedUser = user;
            }
        });

        assert.deepEqual(capturedPayload, { name: 'Priya Kapoor', phone: '9876543210' });
        assert.equal(capturedToken, 'jwt-token');
        assert.equal(successResult.ok, true);
        assert.equal(successResult.kind, 'success');
        assert.equal(successResult.user.name, 'Priya Kapoor');
        assert.deepEqual(syncedUser, successResult.user);

        let apiErrorSynced = false;
        const apiErrorResult = await submitProfileUpdate({
            formData: { name: 'Priya Kapoor', phone: '9876543210' },
            token: 'jwt-token',
            updateCurrentUserImpl: async () => {
                const err = new Error('Email address cannot be modified.');
                err.status = 400;
                throw err;
            },
            updateUser: () => {
                apiErrorSynced = true;
            }
        });
        assert.equal(apiErrorResult.ok, false);
        assert.equal(apiErrorResult.message, 'Email address cannot be modified.');
        assert.equal(apiErrorSynced, false);

        let loggedOut = false;
        const unauthResult = await submitProfileUpdate({
            formData: { name: 'Priya Kapoor', phone: '9876543210' },
            token: 'expired-jwt',
            updateCurrentUserImpl: async () => {
                const err = new Error('Invalid or expired authentication token.');
                err.status = 401;
                throw err;
            },
            onUnauthorized: () => {
                loggedOut = true;
            }
        });
        assert.equal(unauthResult.ok, false);
        assert.equal(unauthResult.unauthorized, true);
        assert.equal(loggedOut, true);
    });

    it('synchronizes AuthContext sessionStorage snapshot without overwriting token and restores on refresh', () => {
        const storage = createMockSessionStorage();

        const initialAuth = writeStoredAuthSnapshot(
            'stable-jwt-token',
            {
                id: 'u-10',
                name: 'Ananya Sharma',
                email: 'ananya@example.com',
                phone: '9876543210'
            },
            storage
        );

        assert.equal(storage.getItem('token'), 'stable-jwt-token');

        const updatedAuth = updateStoredUserSnapshot(
            initialAuth,
            {
                id: 'u-10',
                name: 'Ananya Verma',
                email: 'ananya@example.com',
                phone: '+91 9876501234',
                authProvider: 'local'
            },
            storage
        );

        assert.equal(updatedAuth.token, 'stable-jwt-token');
        assert.equal(storage.getItem('token'), 'stable-jwt-token');
        assert.equal(updatedAuth.user.name, 'Ananya Verma');
        assert.equal(updatedAuth.user.phone, '+91 9876501234');

        // Simulate browser refresh reading from sessionStorage
        const restoredAfterRefresh = readStoredAuthSnapshot(storage);
        assert.deepEqual(restoredAfterRefresh, {
            token: 'stable-jwt-token',
            user: {
                id: 'u-10',
                name: 'Ananya Verma',
                email: 'ananya@example.com',
                phone: '+91 9876501234',
                authProvider: 'local'
            }
        });

        clearStoredAuthSnapshot(storage);
        assert.deepEqual(readStoredAuthSnapshot(storage), { token: null, user: null });
    });

    it('computes profile initials and preserves accessible Profile & Header integration', () => {
        assert.equal(getUserInitials('Ananya Verma', 'a@b.com'), 'AV');
        assert.equal(getUserInitials('Aria', 'a@b.com'), 'AR');
        assert.equal(getUserInitials('', 'maya@example.com'), 'M');

        const profileSource = fs.readFileSync(path.join(srcDir, 'Pages/PROFILE/Profile.jsx'), 'utf8');
        const headerSource = fs.readFileSync(path.join(srcDir, 'Components/Header.jsx'), 'utf8');

        assert.match(profileSource, /<label\s+htmlFor="profile-name"/);
        assert.match(profileSource, /id="profile-name"/);
        assert.match(profileSource, /<label\s+htmlFor="profile-email"/);
        assert.match(profileSource, /id="profile-email"[\s\S]*?readOnly/);
        assert.match(profileSource, /<label\s+htmlFor="profile-phone"/);
        assert.match(profileSource, /id="profile-phone"/);
        assert.match(profileSource, /submittingRef\.current/);
        assert.match(profileSource, /to="\/my-orders"/);
        assert.match(profileSource, /to="\/wishlist"/);
        assert.match(profileSource, /handleLogout/);
        assert.match(profileSource, /id="profile-current-password"/);
        assert.match(profileSource, /id="profile-new-password"/);
        assert.match(profileSource, /id="profile-confirm-password"/);
        assert.match(profileSource, /submittingPasswordRef\.current/);
        assert.match(headerSource, /user\?\.name/);
    });

    it('validates change password fields and handles success/error/unauthorized feedback', async () => {
        assert.deepEqual(validateChangePasswordFields({}), {
            valid: false,
            message: 'Current password is required.'
        });

        assert.deepEqual(
            validateChangePasswordFields({
                currentPassword: 'OldPassword123',
                newPassword: '123',
                confirmPassword: '123'
            }),
            {
                valid: false,
                message: 'New password must be at least 6 characters.'
            }
        );

        assert.deepEqual(
            validateChangePasswordFields({
                currentPassword: 'OldPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'OtherPassword789'
            }),
            {
                valid: false,
                message: 'New password and confirm password do not match.'
            }
        );

        assert.deepEqual(
            validateChangePasswordFields({
                currentPassword: 'OldPassword123',
                newPassword: 'OldPassword123',
                confirmPassword: 'OldPassword123'
            }),
            {
                valid: false,
                message: 'New password must be different from your current password.'
            }
        );

        let apiCalled = false;
        const invalidSubmit = await submitChangePassword({
            formData: {
                currentPassword: 'OldPassword123',
                newPassword: '123',
                confirmPassword: '123'
            },
            token: 'jwt-token',
            changeCurrentPasswordImpl: async () => {
                apiCalled = true;
                return {};
            }
        });
        assert.equal(invalidSubmit.ok, false);
        assert.equal(invalidSubmit.kind, 'error');
        assert.equal(apiCalled, false);

        const successSubmit = await submitChangePassword({
            formData: {
                currentPassword: 'OldPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            },
            token: 'jwt-token',
            changeCurrentPasswordImpl: async (payload, token) => {
                assert.equal(token, 'jwt-token');
                assert.equal(payload.newPassword, 'NewPassword456');
                return { success: true, message: 'Password updated successfully.' };
            }
        });
        assert.deepEqual(successSubmit, {
            ok: true,
            kind: 'success',
            message: 'Password updated successfully.'
        });

        const apiErrorSubmit = await submitChangePassword({
            formData: {
                currentPassword: 'WrongPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            },
            token: 'jwt-token',
            changeCurrentPasswordImpl: async () => {
                const err = new Error('Current password is incorrect.');
                err.status = 400;
                throw err;
            }
        });
        assert.equal(apiErrorSubmit.ok, false);
        assert.equal(apiErrorSubmit.message, 'Current password is incorrect.');

        let loggedOut = false;
        const unauthSubmit = await submitChangePassword({
            formData: {
                currentPassword: 'OldPassword123',
                newPassword: 'NewPassword456',
                confirmPassword: 'NewPassword456'
            },
            token: 'expired-token',
            changeCurrentPasswordImpl: async () => {
                const err = new Error('Invalid or expired authentication token.');
                err.status = 401;
                throw err;
            },
            onUnauthorized: () => {
                loggedOut = true;
            }
        });
        assert.equal(unauthSubmit.ok, false);
        assert.equal(unauthSubmit.unauthorized, true);
        assert.equal(loggedOut, true);
    });
});
