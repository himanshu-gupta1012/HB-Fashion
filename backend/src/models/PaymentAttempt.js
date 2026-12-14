import mongoose from 'mongoose';

const paymentItemSchema = new mongoose.Schema(
    {
        productId: { type: Number, required: true },
        name: { type: String, required: true, trim: true },
        category: { type: String, trim: true, default: '' },
        image: { type: String, trim: true, default: '' },
        selectedSize: { type: String, trim: true, default: '' },
        unitPrice: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1 },
        lineTotal: { type: Number, required: true, min: 0 }
    },
    { _id: false }
);

const paymentShippingAddressSchema = new mongoose.Schema(
    {
        fullName: { type: String, required: true, trim: true },
        email: { type: String, required: true, trim: true, lowercase: true },
        phone: { type: String, required: true, trim: true },
        address: { type: String, required: true, trim: true },
        city: { type: String, required: true, trim: true },
        state: { type: String, required: true, trim: true },
        pincode: { type: String, required: true, trim: true }
    },
    { _id: false }
);

const paymentAttemptSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true
        },
        gatewayOrderId: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
        gatewayPaymentId: {
            type: String,
            trim: true
        },
        idempotencyKey: {
            type: String,
            trim: true
        },
        amountPaise: {
            type: Number,
            required: true,
            min: 100
        },
        currency: {
            type: String,
            required: true,
            default: 'INR',
            trim: true
        },
        items: {
            type: [paymentItemSchema],
            required: true
        },
        shippingAddress: {
            type: paymentShippingAddressSchema,
            required: true
        },
        subtotal: {
            type: Number,
            required: true,
            min: 0
        },
        shippingCharge: {
            type: Number,
            required: true,
            min: 0,
            default: 0
        },
        totalAmount: {
            type: Number,
            required: true,
            min: 0
        },
        status: {
            type: String,
            enum: ['created', 'processing', 'paid', 'failed'],
            default: 'created',
            required: true
        },
        order: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Order',
            default: null
        },
        paidAt: {
            type: Date,
            default: null
        },
        failureReason: {
            type: String,
            trim: true,
            default: ''
        },
        processedWebhookEvents: {
            type: [String],
            default: []
        }
    },
    {
        timestamps: true
    }
);

paymentAttemptSchema.index(
    { user: 1, idempotencyKey: 1 },
    {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } }
    }
);

const PaymentAttempt = mongoose.model('PaymentAttempt', paymentAttemptSchema);

export default PaymentAttempt;
