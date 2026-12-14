import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {
    ADDRESS_TYPES,
    PHONE_REGEX,
    PINCODE_REGEX
} from '../utils/addressValidation.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_SAVED_ADDRESSES = 10;

const savedAddressSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: [true, 'Full name is required'],
            trim: true,
            minlength: [2, 'Full name must be between 2 and 80 characters'],
            maxlength: [80, 'Full name must be between 2 and 80 characters']
        },
        phone: {
            type: String,
            required: [true, 'Phone number is required'],
            trim: true,
            validate: {
                validator: (value) => {
                    if (typeof value !== 'string') return false;
                    const digitsOnly = value.replace(/\D/g, '');
                    return (
                        PHONE_REGEX.test(value) &&
                        digitsOnly.length >= 7 &&
                        digitsOnly.length <= 15
                    );
                },
                message: 'Please provide a valid phone number'
            }
        },
        addressLine: {
            type: String,
            required: [true, 'Address line is required'],
            trim: true,
            minlength: [5, 'Address line must be between 5 and 300 characters'],
            maxlength: [300, 'Address line must be between 5 and 300 characters']
        },
        landmark: {
            type: String,
            trim: true,
            maxlength: [120, 'Landmark cannot exceed 120 characters'],
            default: ''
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
        },
        addressType: {
            type: String,
            enum: {
                values: ADDRESS_TYPES,
                message: 'Address type must be Home, Work, or Other'
            },
            default: 'Home'
        },
        isDefault: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Name is required'],
            trim: true,
            minlength: [2, 'Name must be at least 2 characters'],
            maxlength: [80, 'Name cannot exceed 80 characters']
        },
        email: {
            type: String,
            required: [true, 'Email is required'],
            trim: true,
            lowercase: true,
            unique: true,
            match: [EMAIL_REGEX, 'Please provide a valid email address']
        },
        phone: {
            type: String,
            trim: true,
            default: '',
            validate: {
                validator: (value) => {
                    if (!value) return true;
                    const digitsOnly = value.replace(/\D/g, '');
                    return PHONE_REGEX.test(value) && digitsOnly.length >= 7 && digitsOnly.length <= 15;
                },
                message: 'Please provide a valid phone number'
            }
        },
        authProvider: {
            type: String,
            enum: ['local', 'google'],
            default: 'local'
        },
        googleId: {
            type: String,
            trim: true,
            unique: true,
            sparse: true
        },
        password: {
            type: String,
            required: [
                function () {
                    return this.authProvider === 'local';
                },
                'Password is required'
            ],
            minlength: [6, 'Password must be at least 6 characters'],
            select: false
        },
        resetPasswordToken: {
            type: String,
            select: false,
            index: { sparse: true }
        },
        resetPasswordExpires: {
            type: Date,
            select: false
        },
        addresses: {
            type: [savedAddressSchema],
            default: [],
            select: false,
            validate: {
                validator: (list) => !Array.isArray(list) || list.length <= MAX_SAVED_ADDRESSES,
                message: `You can save up to ${MAX_SAVED_ADDRESSES} addresses per account.`
            }
        }
    },
    {
        timestamps: true
    }
);

userSchema.pre('save', async function () {
    if (!this.isModified('password') || !this.password) {
        return;
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model('User', userSchema);

export default User;
