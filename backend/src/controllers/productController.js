import mongoose from 'mongoose';
import Product, { PRODUCT_COLLECTIONS } from '../models/Product.js';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;
const MAX_CATEGORY_LENGTH = 60;
const SLUG_REGEX = /^[a-z0-9-]+$/i;

const SORT_OPTIONS = new Map([
    ['default', { productId: 1 }],
    ['price_asc', { price: 1, productId: 1 }],
    ['low-to-high', { price: 1, productId: 1 }],
    ['price_desc', { price: -1, productId: 1 }],
    ['high-to-low', { price: -1, productId: 1 }],
    ['newest', { createdAt: -1, productId: 1 }]
]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatProductResponse = (doc) => ({
    id: doc.productId,
    productId: doc.productId,
    mongoId: doc._id,
    name: doc.name,
    slug: doc.slug,
    category: doc.category,
    collection: doc.collection,
    price: doc.price,
    oldPrice: doc.oldPrice,
    discount: doc.discount,
    image: doc.image,
    description: doc.description,
    sizes: Array.isArray(doc.sizes) ? doc.sizes : [],
    stock: doc.stock,
    ratings: doc.ratings || { average: 4.5, count: 0 },
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
});

const parsePositiveIntegerParam = (rawValue, fieldName, defaultValue, maxValue) => {
    if (rawValue === undefined || rawValue === '') {
        return { value: defaultValue };
    }

    if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue.trim())) {
        return { error: `${fieldName} must be a positive whole number` };
    }

    const parsed = Number(rawValue.trim());
    if (!Number.isInteger(parsed) || parsed < 1) {
        return { error: `${fieldName} must be at least 1` };
    }

    if (maxValue && parsed > maxValue) {
        return { error: `${fieldName} cannot exceed ${maxValue}` };
    }

    return { value: parsed };
};

export const getProducts = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const query = req.query || {};

        const pageResult = parsePositiveIntegerParam(query.page, 'page', DEFAULT_PAGE);
        if (pageResult.error) {
            return res.status(400).json({ success: false, message: pageResult.error });
        }

        const limitResult = parsePositiveIntegerParam(
            query.limit,
            'limit',
            DEFAULT_LIMIT,
            MAX_LIMIT
        );
        if (limitResult.error) {
            return res.status(400).json({ success: false, message: limitResult.error });
        }

        const sortKey =
            query.sort === undefined || query.sort === ''
                ? 'default'
                : typeof query.sort === 'string'
                  ? query.sort.trim().toLowerCase()
                  : '';
        const sortSpec = SORT_OPTIONS.get(sortKey);
        if (!sortSpec) {
            return res.status(400).json({
                success: false,
                message:
                    'Invalid sort option. Allowed values: default, price_asc, low-to-high, price_desc, high-to-low, newest'
            });
        }

        const filter = { isActive: true };

        if (query.collection !== undefined && query.collection !== '') {
            if (typeof query.collection !== 'string') {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid collection filter'
                });
            }

            const normalizedCollection = query.collection.trim().toLowerCase();
            if (!PRODUCT_COLLECTIONS.includes(normalizedCollection)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid collection filter. Allowed values: ${PRODUCT_COLLECTIONS.join(', ')}`
                });
            }
            filter.collection = normalizedCollection;
        }

        if (query.category !== undefined && query.category !== '') {
            if (typeof query.category !== 'string') {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid category filter'
                });
            }

            const trimmedCategory = query.category.trim();
            if (trimmedCategory.length > MAX_CATEGORY_LENGTH) {
                return res.status(400).json({
                    success: false,
                    message: `Category filter cannot exceed ${MAX_CATEGORY_LENGTH} characters`
                });
            }

            if (trimmedCategory.toLowerCase() !== 'all') {
                filter.category = new RegExp(`^${escapeRegex(trimmedCategory)}$`, 'i');
            }
        }

        const rawSearch = query.search ?? query.q;
        if (rawSearch !== undefined && rawSearch !== '') {
            if (typeof rawSearch !== 'string') {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid search query'
                });
            }

            const trimmedSearch = rawSearch.trim();
            if (trimmedSearch.length > MAX_SEARCH_LENGTH) {
                return res.status(400).json({
                    success: false,
                    message: `Search query cannot exceed ${MAX_SEARCH_LENGTH} characters`
                });
            }

            const terms = trimmedSearch.split(/\s+/).filter(Boolean);
            if (terms.length > 0) {
                filter.$and = terms.map((term) => {
                    const regex = new RegExp(escapeRegex(term), 'i');
                    return {
                        $or: [{ name: regex }, { category: regex }, { collection: regex }]
                    };
                });
            }
        }

        const page = pageResult.value;
        const limit = limitResult.value;
        const skip = (page - 1) * limit;

        const [totalProducts, docs] = await Promise.all([
            Product.countDocuments(filter),
            Product.find(filter).sort(sortSpec).skip(skip).limit(limit)
        ]);

        const totalPages = totalProducts === 0 ? 0 : Math.ceil(totalProducts / limit);

        return res.status(200).json({
            success: true,
            products: docs.map(formatProductResponse),
            pagination: {
                page,
                limit,
                totalProducts,
                totalPages,
                hasNextPage: page < totalPages,
                hasPrevPage: page > 1
            }
        });
    } catch (error) {
        return next(error);
    }
};

export const getProductById = async (req, res, next) => {
    try {
        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                success: false,
                message: 'Database is not connected. Please try again later.'
            });
        }

        const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
        if (!rawId) {
            return res.status(400).json({
                success: false,
                message: 'Invalid product identifier'
            });
        }

        let lookupFilter;
        if (/^\d+$/.test(rawId)) {
            const numericId = Number(rawId);
            if (!Number.isInteger(numericId) || numericId < 1) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid product ID'
                });
            }
            lookupFilter = { productId: numericId, isActive: true };
        } else if (mongoose.Types.ObjectId.isValid(rawId)) {
            lookupFilter = { _id: rawId, isActive: true };
        } else if (rawId.length <= 180 && SLUG_REGEX.test(rawId)) {
            lookupFilter = { slug: rawId.toLowerCase(), isActive: true };
        } else {
            return res.status(400).json({
                success: false,
                message: 'Invalid product identifier'
            });
        }

        const product = await Product.findOne(lookupFilter);
        if (!product) {
            return res.status(404).json({
                success: false,
                message: 'Product not found'
            });
        }

        return res.status(200).json({
            success: true,
            product: formatProductResponse(product)
        });
    } catch (error) {
        return next(error);
    }
};
