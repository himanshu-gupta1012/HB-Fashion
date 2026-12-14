const BLOCKED_REDIRECT_PATHS = new Set([
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password'
]);

/**
 * Builds router state for ProtectedRoute redirects so Login can distinguish
 * intentional protected-route redirects from normal navigation or logout.
 */
export const buildProtectedRedirectState = (location) => ({
    from: {
        pathname: typeof location?.pathname === 'string' ? location.pathname : '/',
        search: typeof location?.search === 'string' ? location.search : '',
        hash: typeof location?.hash === 'string' ? location.hash : ''
    },
    fromProtectedRoute: true
});

/**
 * Resolves the post-login destination.
 * Only honors `state.from` when it originated from an active ProtectedRoute guard
 * on a non-auth internal route; normal logins and post-logout logins default to `/`.
 */
export const resolvePostLoginRedirect = (locationState) => {
    if (!locationState || locationState.fromProtectedRoute !== true) {
        return '/';
    }

    const from = locationState.from;
    const pathname = typeof from?.pathname === 'string' ? from.pathname : '';

    if (
        !pathname.startsWith('/') ||
        pathname.startsWith('//') ||
        BLOCKED_REDIRECT_PATHS.has(pathname)
    ) {
        return '/';
    }

    const search = typeof from?.search === 'string' ? from.search : '';
    const hash = typeof from?.hash === 'string' ? from.hash : '';

    return `${pathname}${search}${hash}`;
};
