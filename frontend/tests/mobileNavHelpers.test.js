import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    formatNavBadgeCount,
    getAccountNavConfig,
    getMobileNavItems
} from '../src/utils/mobileNavHelpers.js';

describe('Mobile bottom navigation helpers', () => {
    it('formats badge counts safely and caps large counts at 99+', () => {
        assert.equal(formatNavBadgeCount(0), '0');
        assert.equal(formatNavBadgeCount(-3), '0');
        assert.equal(formatNavBadgeCount(NaN), '0');
        assert.equal(formatNavBadgeCount(3.8), '3');
        assert.equal(formatNavBadgeCount(99), '99');
        assert.equal(formatNavBadgeCount(100), '99+');
    });

    it('resolves Account route and active state for logged-out vs logged-in users', () => {
        const guestOnHome = getAccountNavConfig({
            isAuthenticated: false,
            user: null,
            pathname: '/'
        });
        assert.equal(guestOnHome.to, '/login');
        assert.equal(guestOnHome.state, null);
        assert.equal(guestOnHome.isAuthenticated, false);
        assert.equal(guestOnHome.isActiveOverride, false);
        assert.equal(guestOnHome.ariaLabel, 'Account — Sign in');

        const guestOnSignup = getAccountNavConfig({
            isAuthenticated: false,
            user: null,
            pathname: '/signup'
        });
        assert.equal(guestOnSignup.to, '/login');
        assert.equal(guestOnSignup.isActiveOverride, true);

        const signedIn = getAccountNavConfig({
            isAuthenticated: true,
            user: { name: 'Aarav Sharma', email: 'aarav@example.com' },
            pathname: '/profile'
        });
        assert.equal(signedIn.to, '/profile');
        assert.equal(signedIn.isAuthenticated, true);
        assert.equal(signedIn.isActiveOverride, false);
        assert.equal(signedIn.ariaLabel, 'Account (Aarav Sharma)');
    });

    it('builds all five navigation items with routes, badges, and singular/plural labels', () => {
        const items = getMobileNavItems({
            isAuthenticated: true,
            user: { name: 'Riya' },
            pathname: '/cart',
            cartCount: 1,
            wishlistCount: 4
        });

        assert.equal(items.length, 5);
        assert.deepEqual(
            items.map((item) => ({ key: item.key, label: item.label, to: item.to })),
            [
                { key: 'home', label: 'Home', to: '/' },
                { key: 'shop', label: 'Shop', to: '/products' },
                { key: 'wishlist', label: 'Wishlist', to: '/wishlist' },
                { key: 'cart', label: 'Cart', to: '/cart' },
                { key: 'account', label: 'Account', to: '/profile' }
            ]
        );

        assert.equal(items[0].end, true);
        assert.equal(items[2].badgeCount, 4);
        assert.equal(items[2].badgeText, '4');
        assert.equal(items[2].ariaLabel, 'Wishlist (4 items)');
        assert.equal(items[3].badgeCount, 1);
        assert.equal(items[3].badgeText, '1');
        assert.equal(items[3].ariaLabel, 'Cart (1 item)');
        assert.equal(items[4].isAuthenticated, true);
    });
});
