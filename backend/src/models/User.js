import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,15}$/;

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
