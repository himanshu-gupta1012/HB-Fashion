const AUTH_ROUTES = new Set(['/login', '/signup']);

/**
 * Formats cart or wishlist counts for compact mobile navigation badges.
 */
export const formatNavBadgeCount = (count) => {
    const numeric = Number(count);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return '0';
    }

    const whole = Math.floor(numeric);
    return whole > 99 ? '99+' : String(whole);
};

/**
 * Resolves the Account navigation target and active matching based on auth state.
 */
export const getAccountNavConfig = ({ isAuthenticated, user, pathname = '' } = {}) => {
    if (isAuthenticated) {
        const displayName = typeof user?.name === 'string' ? user.name.trim() : '';
        return {
            to: '/profile',
            state: undefined,
            label: 'Account',
            isAuthenticated: true,
            isActiveOverride: false,
            ariaLabel: displayName ? `Account (${displayName})` : 'Account'
        };
    }

    return {
        to: '/login',
        state: null,
        label: 'Account',
        isAuthenticated: false,
        isActiveOverride: AUTH_ROUTES.has(pathname),
        ariaLabel: 'Account — Sign in'
    };
};

/**
 * Builds the 5 mobile bottom navigation items reusing existing app routes.
 */
export const getMobileNavItems = ({
    isAuthenticated = false,
    user = null,
    pathname = '',
    cartCount = 0,
    wishlistCount = 0
} = {}) => {
    const safeWishlistCount = Number.isFinite(Number(wishlistCount))
        ? Math.max(0, Math.floor(Number(wishlistCount)))
        : 0;
    const safeCartCount = Number.isFinite(Number(cartCount))
        ? Math.max(0, Math.floor(Number(cartCount)))
        : 0;

    const accountConfig = getAccountNavConfig({
        isAuthenticated,
        user,
        pathname
    });

    return [
        {
            key: 'home',
            label: 'Home',
            to: '/',
            end: true,
            ariaLabel: 'Home'
        },
        {
            key: 'shop',
            label: 'Shop',
            to: '/products',
            end: false,
            ariaLabel: 'Shop'
        },
        {
            key: 'wishlist',
            label: 'Wishlist',
            to: '/wishlist',
            end: false,
            badgeCount: safeWishlistCount,
            badgeText: formatNavBadgeCount(safeWishlistCount),
            ariaLabel: `Wishlist (${safeWishlistCount} ${safeWishlistCount === 1 ? 'item' : 'items'})`
        },
        {
            key: 'cart',
            label: 'Cart',
            to: '/cart',
            end: false,
            badgeCount: safeCartCount,
            badgeText: formatNavBadgeCount(safeCartCount),
            ariaLabel: `Cart (${safeCartCount} ${safeCartCount === 1 ? 'item' : 'items'})`
        },
        {
            key: 'account',
            end: false,
            ...accountConfig
        }
    ];
};
