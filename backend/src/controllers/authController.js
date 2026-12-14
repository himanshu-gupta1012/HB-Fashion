import crypto from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import { sendEmail } from '../services/emailService.js';
import { buildPasswordResetEmailTemplate } from '../services/emailTemplates.js';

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

const PROFILE_EDITABLE_FIELDS = new Set(['name', 'phone']);
const CHANGE_PASSWORD_FIELDS = new Set([
    'currentPassword',
    'newPassword',
    'confirmPassword'
]);
const FORGOT_PASSWORD_FIELDS = new Set(['email']);
const RESET_PASSWORD_FIELDS = new Set(['token', 'newPassword', 'confirmPassword']);
const RESET_TOKEN_TTL_MINUTES = 15;
const GENERIC_FORGOT_PASSWORD_MESSAGE =
    'If an account with that email exists, password reset instructions have been sent.';

const hashResetToken = (rawToken) =>
    crypto.createHash('sha256').update(rawToken).digest('hex');

const resolveValidatedFrontendUrl = () => {
    const rawFrontendUrl = process.env.FRONTEND_URL?.trim();
    const rawClientOrigin = (process.env.CLIENT_URL || 'http://localhost:5173')
        .split(',')[0]
        ?.trim();
    const candidate = rawFrontendUrl || rawClientOrigin || 'http://localhost:5173';

    try {
        const parsed = new URL(candidate);
        if (
            (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
            !parsed.hostname ||
            parsed.username ||
            parsed.password
        ) {
            return { valid: false, url: '' };
        }
        return { valid: true, url: parsed.origin };
    } catch {
        return { valid: false, url: '' };
    }
};

const formatUserResponse = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone
});

const formatProfileResponse = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    authProvider: user.authProvider || 'local'
});

const validateAndNormalizeName = (rawName) => {
    if (typeof rawName !== 'string' || !rawName.trim()) {
        return { valid: false, message: 'Name is required' };
    }

    const trimmedName = rawName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
        return {
            valid: false,
            message: 'Name must be between 2 and 80 characters'
        };
    }

    return { valid: true, value: trimmedName };
};

const validateAndNormalizePhone = (rawPhone) => {
    if (typeof rawPhone !== 'string') {
        return { valid: false, message: 'Please provide a valid phone number' };
    }

    const normalizedPhone = rawPhone.trim();
    if (!normalizedPhone) {
        return { valid: true, value: '' };
    }

    const digitsOnly = normalizedPhone.replace(/\D/g, '');
    if (
        !PHONE_REGEX.test(normalizedPhone) ||
        digitsOnly.length < 7 ||
        digitsOnly.length > 15
    ) {
        return { valid: false, message: 'Please provide a valid phone number' };
    }

    return { valid: true, value: normalizedPhone };
};

export const signup = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const { name, email, phone, password } = req.body || {};

        const nameValidation = validateAndNormalizeName(name);
        if (!nameValidation.valid) {
            return res.status(400).json({
                success: false,
                message: nameValidation.message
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
            const phoneValidation = validateAndNormalizePhone(phone);
            if (!phoneValidation.valid) {
                return res.status(400).json({
                    success: false,
                    message: phoneValidation.message
                });
            }
            normalizedPhone = phoneValidation.value;
        }

        const existingUser = await User.findOne({ email: normalizedEmail });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists'
            });
        }

        const user = await User.create({
            name: nameValidation.value,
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

export const getMe = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.'
            });
        }

        const user = await User.findById(req.user._id).select('name email phone authProvider');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        return res.status(200).json({
            success: true,
            user: formatProfileResponse(user)
        });
    } catch (error) {
        return next(error);
    }
};

export const updateMe = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.'
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid profile update payload.'
            });
        }

        const providedKeys = Object.keys(body);
        if (providedKeys.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please provide name or phone to update.'
            });
        }

        if (Object.prototype.hasOwnProperty.call(body, 'email')) {
            return res.status(400).json({
                success: false,
                message: 'Email address cannot be modified.'
            });
        }

        const unexpectedKeys = providedKeys.filter(
            (key) => !PROFILE_EDITABLE_FIELDS.has(key)
        );
        if (unexpectedKeys.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Only name and phone can be updated. Unexpected fields are not allowed.'
            });
        }

        const updates = {};

        if (Object.prototype.hasOwnProperty.call(body, 'name')) {
            const nameValidation = validateAndNormalizeName(body.name);
            if (!nameValidation.valid) {
                return res.status(400).json({
                    success: false,
                    message: nameValidation.message
                });
            }
            updates.name = nameValidation.value;
        }

        if (Object.prototype.hasOwnProperty.call(body, 'phone')) {
            const phoneValidation = validateAndNormalizePhone(body.phone);
            if (!phoneValidation.valid) {
                return res.status(400).json({
                    success: false,
                    message: phoneValidation.message
                });
            }
            updates.phone = phoneValidation.value;
        }

        const updatedUser = await User.findByIdAndUpdate(
            req.user._id,
            { $set: updates },
            { new: true, runValidators: true }
        ).select('name email phone authProvider');

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Profile updated successfully.',
            user: formatProfileResponse(updatedUser)
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid profile input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return next(error);
    }
};

export const changePassword = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        if (!req.user?._id) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.'
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid password change payload.'
            });
        }

        const providedKeys = Object.keys(body);
        const unexpectedKeys = providedKeys.filter(
            (key) => !CHANGE_PASSWORD_FIELDS.has(key)
        );
        if (unexpectedKeys.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Unexpected fields are not allowed.'
            });
        }

        const user = await User.findById(req.user._id).select('+password');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        if (!user.password) {
            return res.status(400).json({
                success: false,
                code: 'PASSWORD_NOT_SET',
                message:
                    user.authProvider === 'google'
                        ? 'This account uses Google Sign-In and does not currently have a password.'
                        : 'This account does not currently have a password set.'
            });
        }

        const { currentPassword, newPassword, confirmPassword } = body;

        if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Current password is required.'
            });
        }

        if (typeof newPassword !== 'string' || newPassword.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'New password is required.'
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters'
            });
        }

        if (typeof confirmPassword !== 'string' || confirmPassword.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please confirm your new password.'
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'New password and confirm password do not match.'
            });
        }

        const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
        if (!isCurrentPasswordValid) {
            return res.status(400).json({
                success: false,
                message: 'Current password is incorrect.'
            });
        }

        const isSamePassword =
            newPassword === currentPassword ||
            (await bcrypt.compare(newPassword, user.password));
        if (isSamePassword) {
            return res.status(400).json({
                success: false,
                message: 'New password must be different from your current password.'
            });
        }

        user.password = newPassword;
        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Password updated successfully.'
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid password input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return next(error);
    }
};

export const forgotPassword = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.'
            });
        }

        const unexpectedKeys = Object.keys(body).filter(
            (key) => !FORGOT_PASSWORD_FIELDS.has(key)
        );
        if (unexpectedKeys.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Unexpected fields are not allowed.'
            });
        }

        const rawEmail = body.email;
        if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.'
            });
        }

        const normalizedEmail = rawEmail.trim().toLowerCase();
        if (!EMAIL_REGEX.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address.'
            });
        }

        const frontendUrlResult = resolveValidatedFrontendUrl();
        if (!frontendUrlResult.valid) {
            return res.status(500).json({
                success: false,
                message: 'Server configuration error: FRONTEND_URL is not valid'
            });
        }

        const user = await User.findOne({ email: normalizedEmail }).select(
            '+password +resetPasswordToken +resetPasswordExpires'
        );

        // Return the exact same generic response for unregistered and Google-only accounts
        if (!user || !user.password) {
            return res.status(200).json({
                success: true,
                message: GENERIC_FORGOT_PASSWORD_MESSAGE
            });
        }

        const rawToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = hashResetToken(rawToken);
        const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

        user.resetPasswordToken = hashedToken;
        user.resetPasswordExpires = expiresAt;
        await user.save();

        const resetUrl = `${frontendUrlResult.url}/reset-password?token=${encodeURIComponent(rawToken)}`;
        const emailContent = buildPasswordResetEmailTemplate({
            customerName: user.name,
            resetUrl,
            expiresInMinutes: RESET_TOKEN_TTL_MINUTES
        });

        const sendEmailImpl = req.app?.locals?.sendEmail || sendEmail;
        let emailResult;
        try {
            emailResult = await sendEmailImpl({
                to: user.email,
                subject: emailContent.subject,
                text: emailContent.text,
                html: emailContent.html
            });
        } catch {
            emailResult = { success: false };
        }

        if (!emailResult?.success) {
            user.resetPasswordToken = undefined;
            user.resetPasswordExpires = undefined;
            await user.save();
        }

        return res.status(200).json({
            success: true,
            message: GENERIC_FORGOT_PASSWORD_MESSAGE
        });
    } catch (error) {
        return next(error);
    }
};

export const resetPassword = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const body = req.body;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid password reset payload.'
            });
        }

        const unexpectedKeys = Object.keys(body).filter(
            (key) => !RESET_PASSWORD_FIELDS.has(key)
        );
        if (unexpectedKeys.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Unexpected fields are not allowed.'
            });
        }

        const { token, newPassword, confirmPassword } = body;

        if (typeof token !== 'string' || !token.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Reset token is invalid or has expired.'
            });
        }

        if (typeof newPassword !== 'string' || newPassword.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'New password is required.'
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters'
            });
        }

        if (typeof confirmPassword !== 'string' || confirmPassword.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please confirm your new password.'
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'New password and confirm password do not match.'
            });
        }

        const hashedToken = hashResetToken(token.trim());
        const user = await User.findOne({
            resetPasswordToken: hashedToken,
            resetPasswordExpires: { $gt: new Date() }
        }).select('+password +resetPasswordToken +resetPasswordExpires');

        if (!user || !user.password) {
            if (user && !user.password) {
                user.resetPasswordToken = undefined;
                user.resetPasswordExpires = undefined;
                await user.save();
            }

            return res.status(400).json({
                success: false,
                message: 'Reset token is invalid or has expired.'
            });
        }

        user.password = newPassword;
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        await user.save();

        return res.status(200).json({
            success: true,
            message: 'Your password has been reset successfully. Please sign in with your new password.'
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid password input';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return next(error);
    }
};
