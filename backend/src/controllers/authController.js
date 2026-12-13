import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;

let cachedGoogleClient = null;
let cachedGoogleClientId = '';

const getGoogleOAuthClient = (googleClientId) => {
    if (!cachedGoogleClient || cachedGoogleClientId !== googleClientId) {
        cachedGoogleClient = new OAuth2Client(googleClientId);
        cachedGoogleClientId = googleClientId;
    }

    return cachedGoogleClient;
};

const signAuthToken = (userId, jwtSecret) =>
    jwt.sign({ id: userId.toString() }, jwtSecret, { expiresIn: '1d' });

const formatUserResponse = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone
});

export const signup = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { name, email, phone, password } = req.body || {};

        if (typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Name is required'
            });
        }

        if (name.trim().length < 2) {
            return res.status(400).json({
                success: false,
                message: 'Name must be at least 2 characters'
            });
        }

        if (typeof email !== 'string' || !email.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Email is required'
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        if (!EMAIL_REGEX.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address'
            });
        }

        if (typeof password !== 'string' || password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters'
            });
        }

        let normalizedPhone = '';
        if (phone !== undefined && phone !== null && phone !== '') {
            if (typeof phone !== 'string') {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid phone number'
                });
            }

            normalizedPhone = phone.trim();
            const digitsOnly = normalizedPhone.replace(/\D/g, '');
            if (
                normalizedPhone &&
                (!PHONE_REGEX.test(normalizedPhone) ||
                    digitsOnly.length < 7 ||
                    digitsOnly.length > 15)
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid phone number'
                });
            }
        }

        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists'
            });
        }

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            phone: normalizedPhone,
            password
        });

        return res.status(201).json({
            success: true,
            message: 'User registered successfully',
            user: {
                ...formatUserResponse(user),
                createdAt: user.createdAt
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists'
            });
        }

        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid user input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return next(error);
    }
};

export const login = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { email, password } = req.body || {};

        if (typeof email !== 'string' || !email.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Email is required'
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        if (!EMAIL_REGEX.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address'
            });
        }

        if (typeof password !== 'string' || password.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Password is required'
            });
        }

        const jwtSecret = process.env.JWT_SECRET?.trim();
        if (!jwtSecret) {
            return res.status(500).json({
                success: false,
                message: 'Server configuration error: JWT_SECRET is not configured'
            });
        }

        const user = await User.findOne({ email: normalizedEmail }).select('+password');
        const invalidCredentialsMessage = 'Invalid email or password';

        if (!user || !user.password) {
            return res.status(401).json({
                success: false,
                message: invalidCredentialsMessage
            });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: invalidCredentialsMessage
            });
        }

        const token = signAuthToken(user._id, jwtSecret);

        return res.status(200).json({
            success: true,
            message: 'Login successful',
            token,
            user: formatUserResponse(user)
        });
    } catch (error) {
        return next(error);
    }
};

export const googleLogin = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { credential } = req.body || {};
        if (typeof credential !== 'string' || !credential.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Google credential is required'
            });
        }

        const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
        if (!googleClientId) {
            return res.status(500).json({
                success: false,
                message: 'Server configuration error: GOOGLE_CLIENT_ID is not configured'
            });
        }

        const jwtSecret = process.env.JWT_SECRET?.trim();
        if (!jwtSecret) {
            return res.status(500).json({
                success: false,
                message: 'Server configuration error: JWT_SECRET is not configured'
            });
        }

        const client = getGoogleOAuthClient(googleClientId);
        let payload;

        try {
            const ticket = await client.verifyIdToken({
                idToken: credential.trim(),
                audience: googleClientId
            });
            payload = ticket.getPayload();
        } catch {
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired Google credential'
            });
        }

        if (
            !payload ||
            typeof payload.sub !== 'string' ||
            !payload.sub.trim() ||
            typeof payload.email !== 'string' ||
            !payload.email.trim()
        ) {
            return res.status(401).json({
                success: false,
                message: 'Invalid Google account payload'
            });
        }

        if (payload.email_verified !== true) {
            return res.status(401).json({
                success: false,
                message: 'Google account email is not verified'
            });
        }

        const googleId = payload.sub.trim();
        const normalizedEmail = payload.email.trim().toLowerCase();

        if (!EMAIL_REGEX.test(normalizedEmail)) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email returned by Google'
            });
        }

        let user = await User.findOne({
            $or: [{ googleId }, { email: normalizedEmail }]
        });

        if (user) {
            if (user.googleId && user.googleId !== googleId) {
                return res.status(401).json({
                    success: false,
                    message: 'Google account verification failed'
                });
            }

            if (!user.googleId) {
                user.googleId = googleId;
                await user.save();
            }
        } else {
            const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
            const safeName =
                rawName.length >= 2
                    ? rawName.slice(0, 80)
                    : normalizedEmail.split('@')[0].slice(0, 80).padEnd(2, 'u');

            user = await User.create({
                name: safeName,
                email: normalizedEmail,
                googleId,
                authProvider: 'google'
            });
        }

        const token = signAuthToken(user._id, jwtSecret);

        return res.status(200).json({
            success: true,
            message: 'Google login successful',
            token,
            user: formatUserResponse(user)
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'An account conflict occurred. Please try again.'
            });
        }

        return next(error);
    }
};
