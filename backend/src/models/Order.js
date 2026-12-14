import mongoose from 'mongoose';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

const orderItemSchema = new mongoose.Schema(
    {
        productId: {
            type: Number,
            required: [true, 'Product ID is required']
        },
        name: {
            type: String,
            required: [true, 'Product name is required'],
            trim: true
        },
        category: {
            type: String,
            trim: true,
            default: ''
        },
        image: {
            type: String,
            trim: true,
            default: ''
        },
        selectedSize: {
            type: String,
            trim: true,
            maxlength: [20, 'Selected size cannot exceed 20 characters'],
            default: ''
        },
        unitPrice: {
            type: Number,
            required: [true, 'Unit price is required'],
            min: [0, 'Unit price cannot be negative']
        },
        quantity: {
            type: Number,
            required: [true, 'Quantity is required'],
            min: [1, 'Quantity must be at least 1'],
            validate: {
                validator: Number.isInteger,
                message: 'Quantity must be a whole number'
            }
        },
        lineTotal: {
            type: Number,
            required: [true, 'Line total is required'],
            min: [0, 'Line total cannot be negative']
        }
    },
    { _id: false }
);

const shippingAddressSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: [true, 'Full name is required'],
            trim: true,
            minlength: [2, 'Full name must be at least 2 characters'],
            maxlength: [80, 'Full name cannot exceed 80 characters']
        },
        email: {
            type: String,
            required: [true, 'Email address is required'],
            trim: true,
            lowercase: true,
            match: [EMAIL_REGEX, 'Please provide a valid email address']
        },
        phone: {
            type: String,
            required: [true, 'Phone number is required'],
            trim: true,
            validate: {
                validator: (value) => {
                    if (typeof value !== 'string') return false;
                    const digitsOnly = value.replace(/\D/g, '');
                    return PHONE_REGEX.test(value) && digitsOnly.length >= 7 && digitsOnly.length <= 15;
                },
                message: 'Please provide a valid phone number'
            }
        },
        address: {
            type: String,
            required: [true, 'Street address is required'],
            trim: true,
            minlength: [5, 'Address must be at least 5 characters'],
            maxlength: [300, 'Address cannot exceed 300 characters']
        },
        city: {
            type: String,
            required: [true, 'City is required'],
            trim: true,
            minlength: [2, 'City must be at least 2 characters'],
            maxlength: [80, 'City cannot exceed 80 characters']
        },
        state: {
            type: String,
            required: [true, 'State is required'],
            trim: true,
            minlength: [2, 'State must be at least 2 characters'],
            maxlength: [80, 'State cannot exceed 80 characters']
        },
        pincode: {
            type: String,
            required: [true, 'Pincode is required'],
            trim: true,
            validate: {
                validator: (value) => typeof value === 'string' && PINCODE_REGEX.test(value),
                message: 'Please provide a valid 6-digit Indian PIN code (cannot start with 0)'
            }
        }
    },
    { _id: false }
);

const orderSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Customer reference is required'],
            index: true
        },
        orderNumber: {
            type: String,
            required: true,
            unique: true,
            trim: true
        },
        items: {
            type: [orderItemSchema],
            validate: {
                validator: (items) => Array.isArray(items) && items.length > 0,
                message: 'Order must contain at least one item'
            }
        },
        shippingAddress: {
            type: shippingAddressSchema,
            required: [true, 'Shipping address is required']
        },
        subtotal: {
            type: Number,
            required: true,
            min: [0, 'Subtotal cannot be negative']
        },
        shippingCharge: {
            type: Number,
            required: true,
            min: [0, 'Shipping charge cannot be negative'],
            default: 0
        },
        totalAmount: {
            type: Number,
            required: true,
            min: [0, 'Total amount cannot be negative']
        },
        paymentMethod: {
            type: String,
            enum: ['COD', 'RAZORPAY'],
            default: 'COD',
            required: true
        },
        paymentStatus: {
            type: String,
            enum: ['pending', 'paid', 'failed', 'refund_pending', 'refunded'],
            default: 'pending',
            required: true
        },
        gatewayOrderId: {
            type: String,
            trim: true,
            index: { unique: true, sparse: true }
        },
        gatewayPaymentId: {
            type: String,
            trim: true,
            index: { unique: true, sparse: true }
        },
        paidAt: {
            type: Date,
            default: null
        },
        orderStatus: {
            type: String,
            enum: ['placed', 'confirmed', 'shipped', 'delivered', 'cancelled'],
            default: 'placed',
            required: true
        }
    },
    {
        timestamps: true
    }
);

const Order = mongoose.model('Order', orderSchema);

export default Order;
