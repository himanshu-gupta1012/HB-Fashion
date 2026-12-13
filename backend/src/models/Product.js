import mongoose from 'mongoose';

export const PRODUCT_COLLECTIONS = ['home', 'men', 'women', 'accessories', 'shoes'];

const ratingsSchema = new mongoose.Schema(
    {
        average: {
            type: Number,
            min: [0, 'Rating average cannot be negative'],
            max: [5, 'Rating average cannot exceed 5'],
            default: 4.5
        },
        count: {
            type: Number,
            min: [0, 'Rating count cannot be negative'],
            default: 0,
            validate: {
                validator: Number.isInteger,
                message: 'Rating count must be a whole number'
            }
        }
    },
    { _id: false }
);

const productSchema = new mongoose.Schema(
    {
        productId: {
            type: Number,
            required: [true, 'Product ID is required'],
            unique: true,
            min: [1, 'Product ID must be positive'],
            validate: {
                validator: Number.isInteger,
                message: 'Product ID must be a whole number'
            }
        },
        name: {
            type: String,
            required: [true, 'Product name is required'],
            trim: true,
            minlength: [2, 'Product name must be at least 2 characters'],
            maxlength: [140, 'Product name cannot exceed 140 characters']
        },
        slug: {
            type: String,
            required: [true, 'Product slug is required'],
            unique: true,
            trim: true,
            lowercase: true
        },
        category: {
            type: String,
            required: [true, 'Product category is required'],
            trim: true,
            index: true
        },
        collection: {
            type: String,
            required: [true, 'Product collection is required'],
            enum: PRODUCT_COLLECTIONS,
            lowercase: true,
            trim: true,
            index: true
        },
        price: {
            type: Number,
            required: [true, 'Product price is required'],
            min: [0, 'Product price cannot be negative']
        },
        oldPrice: {
            type: Number,
            min: [0, 'Old price cannot be negative'],
            default: null
        },
        discount: {
            type: String,
            trim: true,
            default: ''
        },
        image: {
            type: String,
            required: [true, 'Product image is required'],
            trim: true
        },
        description: {
            type: String,
            trim: true,
            default: ''
        },
        sizes: {
            type: [String],
            default: []
        },
        stock: {
            type: Number,
            required: true,
            min: [0, 'Stock cannot be negative'],
            default: 25,
            validate: {
                validator: Number.isInteger,
                message: 'Stock must be a whole number'
            }
        },
        ratings: {
            type: ratingsSchema,
            default: () => ({ average: 4.5, count: 12 })
        },
        isActive: {
            type: Boolean,
            default: true,
            index: true
        }
    },
    {
        timestamps: true,
        suppressReservedKeysWarning: true
    }
);

productSchema.index({ isActive: 1, collection: 1, category: 1, price: 1 });

const Product = mongoose.model('Product', productSchema);

export default Product;
