import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_TRUSTED_PROXY_HOPS = 5;

const DEFAULT_RATE_LIMITS = {
    auth: {
        windowMs: DEFAULT_WINDOW_MS,
        limit: 60,
        message: 'Too many authentication requests from this IP. Please try again later.'
    },
    passwordReset: {
        windowMs: DEFAULT_WINDOW_MS,
        limit: 15,
        message: 'Too many password reset requests from this IP. Please try again later.'
    },
    contact: {
        windowMs: DEFAULT_WINDOW_MS,
        limit: 15,
        message: 'Too many contact requests from this IP. Please try again later.'
    },
    orders: {
        windowMs: DEFAULT_WINDOW_MS,
        limit: 120,
        message: 'Too many order requests from this IP. Please try again later.'
    }
};

const parsePositiveInt = (rawValue) => {
    if (typeof rawValue === 'number' && Number.isInteger(rawValue) && rawValue >= 1) {
        return rawValue;
    }
    if (typeof rawValue === 'string' && /^\d+$/.test(rawValue.trim())) {
        const parsed = Number.parseInt(rawValue.trim(), 10);
        if (Number.isInteger(parsed) && parsed >= 1) {
            return parsed;
        }
    }
    return null;
};

/**
 * Resolves Express's `trust proxy` setting safely without blindly trusting
 * arbitrary `X-Forwarded-For` headers (`trust proxy: true` is explicitly refused).
 *
 * - Development / Test (default): `false` (direct socket IP, ignores spoofed headers)
 * - Production (default): `1` (trusts 1 managed reverse-proxy hop, e.g. Nginx/Render/ALB)
 * - `TRUST_PROXY` env override: `'false'`, `'0'`, hop count `1..5`, `'loopback'`,
 *   `'linklocal'`, `'uniquelocal'`, or comma-separated proxy IPs/CIDRs.
 */
export const resolveTrustProxySetting = (
    rawTrustProxy = process.env.TRUST_PROXY,
    nodeEnv = process.env.NODE_ENV
) => {
    const isProduction = String(nodeEnv || '').trim().toLowerCase() === 'production';
    const fallback = isProduction ? 1 : false;

    if (rawTrustProxy === undefined || rawTrustProxy === null || rawTrustProxy === '') {
        return fallback;
    }

    if (typeof rawTrustProxy === 'number') {
        if (rawTrustProxy === 0) return false;
        if (Number.isInteger(rawTrustProxy) && rawTrustProxy >= 1 && rawTrustProxy <= MAX_TRUSTED_PROXY_HOPS) {
            return rawTrustProxy;
        }
        return fallback;
    }

    if (typeof rawTrustProxy === 'boolean') {
        if (rawTrustProxy === false) return false;
        console.warn('TRUST_PROXY=true is unsafe and ignored. Using bounded trust proxy setting.');
        return fallback;
    }

    if (typeof rawTrustProxy !== 'string') {
        return fallback;
    }

    const trimmed = rawTrustProxy.trim();
    if (!trimmed) return fallback;

    const lower = trimmed.toLowerCase();
    if (lower === 'false' || lower === '0' || lower === 'off') {
        return false;
    }

    if (lower === 'true') {
        console.warn('TRUST_PROXY=true is unsafe and ignored. Using bounded trust proxy setting.');
        return fallback;
    }

    if (/^\d+$/.test(trimmed)) {
        const hops = Number.parseInt(trimmed, 10);
        if (hops >= 1 && hops <= MAX_TRUSTED_PROXY_HOPS) {
            return hops;
        }
        return fallback;
    }

    if (trimmed.includes(',')) {
        const entries = trimmed
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean);
        return entries.length > 0 ? entries : fallback;
    }

    return trimmed;
};

/**
 * Configures Helmet HTTP security headers while allowing cross-origin JSON API
 * consumption from allowed frontend origins (`CLIENT_URL`) and Google Sign-In.
 */
export const createHelmetMiddleware = () =>
    helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    });

const createEndpointRateLimiter = ({ windowMs, limit, message }) =>
    rateLimit({
        windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        validate: {
            xForwardedForHeader: false
        },
        handler: (req, res, _next, options) => {
            res.status(options.statusCode).json({
                success: false,
                code: 'RATE_LIMIT_EXCEEDED',
                message
            });
        }
    });

const resolveLimiterConfig = (key, overrideConfig, envOverride) => {
    const base = DEFAULT_RATE_LIMITS[key];
    const envLimit = parsePositiveInt(envOverride);
    const overrideLimit = parsePositiveInt(overrideConfig?.limit);
    const overrideWindowMs = parsePositiveInt(overrideConfig?.windowMs);

    return {
        windowMs: overrideWindowMs ?? base.windowMs,
        limit: overrideLimit ?? envLimit ?? base.limit,
        message:
            typeof overrideConfig?.message === 'string' && overrideConfig.message.trim()
                ? overrideConfig.message.trim()
                : base.message
    };
};

/**
 * Creates independent rate limiters for auth, contact, and order endpoints.
 */
export const createSecurityRateLimiters = (overrides = {}) => ({
    authLimiter: createEndpointRateLimiter(
        resolveLimiterConfig('auth', overrides.auth, process.env.AUTH_RATE_LIMIT_MAX)
    ),
    passwordResetLimiter: createEndpointRateLimiter(
        resolveLimiterConfig(
            'passwordReset',
            overrides.passwordReset,
            process.env.PASSWORD_RESET_RATE_LIMIT_MAX
        )
    ),
    contactLimiter: createEndpointRateLimiter(
        resolveLimiterConfig('contact', overrides.contact, process.env.CONTACT_RATE_LIMIT_MAX)
    ),
    ordersLimiter: createEndpointRateLimiter(
        resolveLimiterConfig('orders', overrides.orders, process.env.ORDER_RATE_LIMIT_MAX)
    )
});
