import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/db.js';

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
    try {
        await connectDB();

        const server = app.listen(PORT, () => {
            console.log(`H&B Fashion backend running on http://localhost:${PORT}`);
        });

        server.on('error', (error) => {
            console.error(`Server failed to start: ${error.message}`);
            process.exit(1);
        });

        const shutdown = async (signal) => {
            console.log(`\n${signal} received. Shutting down gracefully...`);
            server.close(async () => {
                if (mongoose.connection.readyState !== 0) {
                    await mongoose.connection.close();
                }
                process.exit(0);
            });
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
    } catch (error) {
        console.error(`Startup aborted due to database connection error: ${error.message}`);
        process.exit(1);
    }
};

startServer();
