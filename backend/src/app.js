import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes.js';
import addressRoutes from './routes/addressRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import productRoutes from './routes/productRoutes.js';
import {
    createHelmetMiddleware,
    createSecurityRateLimiters,
    resolveTrustProxySetting
} from './middleware/securityMiddleware.js';

const getAllowedOrigins = () =>
    (process.env.CLIENT_URL || 'http://localhost:5173')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

const getDatabaseStatus = () => {
    const isConfigured = Boolean(process.env.MONGODB_URI?.trim());
    if (!isConfigured) {
        return 'not_configured';
    }

    switch (mongoose.connection.readyState) {
        case 1:
            return 'connected';
        case 2:
            return 'connecting';
        case 3:
            return 'disconnecting';
        default:
            return 'disconnected';
    }
};

export const createApp = (options = {}) => {
    const app = express();
    const allowedOrigins = getAllowedOrigins();
    const trustProxySetting =
        options.trustProxy !== undefined
            ? resolveTrustProxySetting(options.trustProxy)
            : resolveTrustProxySetting();

    app.set('trust proxy', trustProxySetting);
    app.use(createHelmetMiddleware());

    app.use(
        cors({
            origin: (origin, callback) => {
                if (!origin || allowedOrigins.includes(origin)) {
                    return callback(null, true);
                }
                return callback(new Error(`Origin ${origin} is not allowed by CORS`));
            },
            credentials: true
        })
    );

    app.post(
        '/api/payments/webhook',
        express.raw({ type: 'application/json', limit: '1mb' }),
        (req, _res, next) => {
            if (Buffer.isBuffer(req.body)) {
                req.rawBody = req.body;
            }
            next();
        }
    );

    app.use(express.json({ limit: '1mb' }));
    app.use(express.urlencoded({ extended: true, limit: '100kb' }));

    const {
        authLimiter,
        passwordResetLimiter,
        contactLimiter,
        ordersLimiter
    } = createSecurityRateLimiters(options.rateLimits);

    app.get('/api/health', (req, res) => {
        res.status(200).json({
            success: true,
            status: 'ok',
            service: 'hb-fashion-backend',
            environment: process.env.NODE_ENV || 'development',
            database: getDatabaseStatus(),
            uptime: Number(process.uptime().toFixed(2)),
            timestamp: new Date().toISOString()
        });
    });

    app.use('/api/auth/forgot-password', passwordResetLimiter);
    app.use('/api/auth/reset-password', passwordResetLimiter);
    app.use('/api/auth', authLimiter, authRoutes);
    app.use('/api/addresses', addressRoutes);
    app.use('/api/orders', ordersLimiter, orderRoutes);
    app.use('/api/payments', ordersLimiter, paymentRoutes);
    app.use('/api/contact', contactLimiter, contactRoutes);
    app.use('/api/products', productRoutes);

    app.use((req, res) => {
        res.status(404).json({
            success: false,
            message: `Route not found: ${req.method} ${req.originalUrl}`
        });
    });

    // Centralized error handler
    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        const statusCode =
            err.statusCode ||
            err.status ||
            (err.type === 'entity.parse.failed' ? 400 : 0) ||
            (err.message?.includes('CORS') ? 403 : 500);
        const isProduction = process.env.NODE_ENV === 'production';

        res.status(statusCode).json({
            success: false,
            message:
                err.type === 'entity.parse.failed'
                    ? 'Invalid JSON payload'
                    : err.message || 'Internal Server Error',
            ...(isProduction ? {} : { stack: err.stack })
        });
    });

    return app;
};

const app = createApp();

export default app;
