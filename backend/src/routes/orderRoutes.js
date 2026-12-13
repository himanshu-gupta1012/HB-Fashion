import { Router } from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
    cancelOrder,
    createOrder,
    getMyOrders,
    getMyOrderById
} from '../controllers/orderController.js';

const router = Router();

router.use(protect);

router.post('/', createOrder);
router.get('/my', getMyOrders);
router.get('/', getMyOrders);
router.patch('/:id/cancel', cancelOrder);
router.get('/:id', getMyOrderById);

export default router;
