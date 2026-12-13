import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

/**
 * Verifies the Bearer JWT from the Authorization header and attaches
 * the authenticated user document to `req.user`.
 */
export const protect = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const authHeader = req.headers.authorization;
        if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.'
            });
        }

        const token = authHeader.slice(7).trim();
        if (!token) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.'
            });
        }

        const jwtSecret = process.env.JWT_SECRET?.trim();
        if (!jwtSecret) {
            return res.status(500).json({
                success: false,
                message: 'Server configuration error: JWT_SECRET is not configured'
            });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, jwtSecret);
        } catch {
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired authentication token. Please log in again.'
            });
        }

        if (!decoded?.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
            return res.status(401).json({
                success: false,
                message: 'Invalid authentication token.'
            });
        }

        const user = await User.findById(decoded.id);
        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'User account no longer exists.'
            });
        }

        req.user = user;
        return next();
    } catch (error) {
        return next(error);
    }
};
