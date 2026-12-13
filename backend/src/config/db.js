import mongoose from 'mongoose';

let listenersRegistered = false;

const registerConnectionListeners = () => {
    if (listenersRegistered) return;
    listenersRegistered = true;

    mongoose.connection.on('error', (error) => {
        console.error(`MongoDB runtime error: ${error.message}`);
    });

    mongoose.connection.on('disconnected', () => {
        console.warn('MongoDB disconnected.');
    });
};

/**
 * Connects to MongoDB using MONGODB_URI when configured.
 * Skips connection with a warning if MONGODB_URI is not set yet.
 */
const connectDB = async () => {
    const mongoUri = process.env.MONGODB_URI?.trim();

    if (!mongoUri) {
        console.warn(
            'MONGODB_URI is not configured in .env. Starting server without a database connection.'
        );
        return { configured: false, connected: false };
    }

    registerConnectionListeners();

    const conn = await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 5000
    });

    console.log(`MongoDB connected: ${conn.connection.host}`);
    return { configured: true, connected: true };
};

export default connectDB;
