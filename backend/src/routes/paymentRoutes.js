import { Router } from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
    createRazorpayOrder,
    handleRazorpayWebhook,
    verifyRazorpayPayment
} from '../controllers/paymentController.js';

const router = Router();

router.post('/webhook', handleRazorpayWebhook);
router.post('/create-order', protect, createRazorpayOrder);
router.post('/verify', protect, verifyRazorpayPayment);

export default router;
