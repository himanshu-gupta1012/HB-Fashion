export const LOW_STOCK_THRESHOLD = 5;

/**
 * Extracts a normalized non-negative integer stock count from a product object
 * or numeric value. Returns null when stock is unavailable (legacy/test items).
 */
export const getNormalizedStock = (productOrStock) => {
    const rawStock =
        productOrStock && typeof productOrStock === 'object'
            ? productOrStock.stock
            : productOrStock;

    if (rawStock === undefined || rawStock === null || rawStock === '' || typeof rawStock === 'boolean') {
        return null;
    }

    const numericStock = Number(rawStock);
    if (!Number.isFinite(numericStock)) {
        return null;
    }

    return Math.max(0, Math.floor(numericStock));
};

/**
 * Computes consistent stock display metadata for cards, details, cart, and wishlist.
 * Returns null when stock is not tracked on the item.
 */
export const getStockStatusMeta = (productOrStock) => {
    const stock = getNormalizedStock(productOrStock);
    if (stock === null) {
        return null;
    }

    if (stock === 0) {
        return {
            status: 'out_of_stock',
            shortLabel: 'Out of Stock',
            label: 'Out of Stock',
            tone: 'out-of-stock',
            available: 0
        };
    }

    if (stock <= LOW_STOCK_THRESHOLD) {
        return {
            status: 'low_stock',
            shortLabel: `Low Stock (${stock} left)`,
            label: `Low Stock (${stock} left)`,
            tone: 'low-stock',
            available: stock
        };
    }

    return {
        status: 'in_stock',
        shortLabel: 'In Stock',
        label: `In Stock (${stock} available)`,
        tone: 'in-stock',
        available: stock
    };
};
