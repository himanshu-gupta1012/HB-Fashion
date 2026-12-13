import mongoose from 'mongoose';
import ContactMessage from '../models/ContactMessage.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME_LENGTH = 80;
const MAX_EMAIL_LENGTH = 160;
const MAX_SUBJECT_LENGTH = 150;
const MAX_MESSAGE_LENGTH = 2000;

const formatContactResponse = (doc) => ({
    id: doc._id,
    name: doc.name,
    email: doc.email,
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    createdAt: doc.createdAt
});

export const submitContactMessage = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const body =
            req.body && typeof req.body === 'object' && !Array.isArray(req.body)
                ? req.body
                : {};

        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name) {
            return res.status(400).json({
                success: false,
                message: 'Name is required'
            });
        }
        if (name.length < 2 || name.length > MAX_NAME_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Name must be between 2 and ${MAX_NAME_LENGTH} characters`
            });
        }

        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (!email) {
            return res.status(400).json({
                success: false,
                message: 'Email is required'
            });
        }
        if (email.length > MAX_EMAIL_LENGTH || !EMAIL_REGEX.test(email)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email address'
            });
        }

        const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
        if (!subject) {
            return res.status(400).json({
                success: false,
                message: 'Subject is required'
            });
        }
        if (subject.length < 3 || subject.length > MAX_SUBJECT_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Subject must be between 3 and ${MAX_SUBJECT_LENGTH} characters`
            });
        }

        const message = typeof body.message === 'string' ? body.message.trim() : '';
        if (!message) {
            return res.status(400).json({
                success: false,
                message: 'Message is required'
            });
        }
        if (message.length < 10 || message.length > MAX_MESSAGE_LENGTH) {
            return res.status(400).json({
                success: false,
                message: `Message must be between 10 and ${MAX_MESSAGE_LENGTH} characters`
            });
        }

        const contactDoc = await ContactMessage.create({
            name,
            email,
            subject,
            message,
            status: 'new'
        });

        return res.status(201).json({
            success: true,
            message: 'Thank you! Your message has been sent successfully.',
            contactMessage: formatContactResponse(contactDoc)
        });
    } catch (error) {
        if (error.name === 'ValidationError') {
            const firstMessage =
                Object.values(error.errors)[0]?.message || 'Invalid contact message details';
            return res.status(400).json({
                success: false,
                message: firstMessage
            });
        }

        return next(error);
    }
};
