import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildProtectedRedirectState,
    resolvePostLoginRedirect
} from '../src/utils/authRedirect.js';

describe('Post-login redirect resolution', () => {
    it('defaults to home (/) when no redirect state is present', () => {
        assert.equal(resolvePostLoginRedirect(null), '/');
        assert.equal(resolvePostLoginRedirect(undefined), '/');
        assert.equal(resolvePostLoginRedirect({}), '/');
    });

    it('ignores stale or non-ProtectedRoute `from` state (e.g., /cart) and redirects to home (/)', () => {
        assert.equal(
            resolvePostLoginRedirect({ from: { pathname: '/cart' } }),
            '/'
        );
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '/cart' },
                fromProtectedRoute: false
            }),
            '/'
        );
    });

    it('redirects back to the originally requested protected page when coming from ProtectedRoute', () => {
        const state = buildProtectedRedirectState({
            pathname: '/checkout',
            search: '?coupon=SAVE10',
            hash: '#summary'
        });

        assert.equal(state.fromProtectedRoute, true);
        assert.equal(resolvePostLoginRedirect(state), '/checkout?coupon=SAVE10#summary');
    });

    it('blocks unsafe or auth-loop redirect targets even if fromProtectedRoute is set', () => {
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '/login' },
                fromProtectedRoute: true
            }),
            '/'
        );
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '/signup' },
                fromProtectedRoute: true
            }),
            '/'
        );
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '/forgot-password' },
                fromProtectedRoute: true
            }),
            '/'
        );
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '/reset-password' },
                fromProtectedRoute: true
            }),
            '/'
        );
        assert.equal(
            resolvePostLoginRedirect({
                from: { pathname: '//evil.example.com' },
                fromProtectedRoute: true
            }),
            '/'
        );
    });
});
