const normalizeText = (value) =>
    typeof value === 'string'
        ? value.trim().toLowerCase().replace(/\s+/g, ' ')
        : '';

/**
 * Filters products by matching every whitespace-separated query term
 * against the product's name or category (case-insensitive).
 */
export const searchProducts = (products, rawQuery = '') => {
    if (!Array.isArray(products)) return [];

    const normalizedQuery = normalizeText(rawQuery);
    if (!normalizedQuery) return products;

    const terms = normalizedQuery.split(' ').filter(Boolean);

    return products.filter((product) => {
        if (!product || typeof product !== 'object') return false;
        const searchableText = `${normalizeText(product.name)} ${normalizeText(product.category)}`;
        return terms.every((term) => searchableText.includes(term));
    });
};

/**
 * Returns a sorted copy of products without mutating the source array.
 */
export const sortProducts = (products, sortOrder = 'default') => {
    if (!Array.isArray(products)) return [];

    if (sortOrder === 'low-to-high') {
        return [...products].sort((a, b) => a.price - b.price);
    }

    if (sortOrder === 'high-to-low') {
        return [...products].sort((a, b) => b.price - a.price);
    }

    return products;
};

/**
 * Builds the /products route URL with an optional `q` search query parameter.
 */
export const buildProductsSearchUrl = (rawQuery = '') => {
    const trimmed = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    return trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products';
};
