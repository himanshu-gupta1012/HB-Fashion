const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const SORT_PARAM_MAP = {
    default: '',
    'low-to-high': 'price_asc',
    price_asc: 'price_asc',
    'high-to-low': 'price_desc',
    price_desc: 'price_desc',
    newest: 'newest'
};

/**
 * Normalizes a MongoDB product response while preserving numeric `id`
 * for Cart, Wishlist, routing, and Order creation compatibility.
 */
export const normalizeCatalogProduct = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }

    const numericId = raw.id ?? raw.productId;
    return {
        ...raw,
        id: numericId,
        productId: raw.productId ?? numericId,
        sizes: Array.isArray(raw.sizes) ? raw.sizes : []
    };
};

const requestProductApi = async (path, options = {}, fallbackErrorMessage) => {
    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/products${path}`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            ...(options.signal ? { signal: options.signal } : {})
        });
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw err;
        }
        throw new Error(
            'Unable to connect to the server. Please make sure the backend is running and try again.',
            { cause: err }
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        const error = new Error(data.message || fallbackErrorMessage);
        error.status = response.status;
        throw error;
    }

    return data;
};

/**
 * Builds query string parameters for GET /api/products.
 */
export const buildProductsQueryString = (params = {}) => {
    const searchParams = new URLSearchParams();

    if (Number.isInteger(params.page) && params.page >= 1) {
        searchParams.set('page', String(params.page));
    }

    if (Number.isInteger(params.limit) && params.limit >= 1) {
        searchParams.set('limit', String(params.limit));
    }

    const collection = typeof params.collection === 'string' ? params.collection.trim().toLowerCase() : '';
    if (collection && collection !== 'all') {
        searchParams.set('collection', collection);
    }

    const category = typeof params.category === 'string' ? params.category.trim() : '';
    if (category && category.toLowerCase() !== 'all') {
        searchParams.set('category', category);
    }

    const rawSearch = params.q ?? params.search;
    const search = typeof rawSearch === 'string' ? rawSearch.trim() : '';
    if (search) {
        searchParams.set('q', search);
    }

    const sortKey = typeof params.sort === 'string' ? params.sort.trim().toLowerCase() : '';
    const mappedSort = SORT_PARAM_MAP[sortKey];
    if (mappedSort) {
        searchParams.set('sort', mappedSort);
    }

    const qs = searchParams.toString();
    return qs ? `?${qs}` : '';
};

/**
 * Fetches paginated, filtered, searched, and sorted products from GET /api/products.
 */
export const fetchProducts = async (params = {}, options = {}) => {
    const queryString = buildProductsQueryString(params);
    const data = await requestProductApi(
        queryString,
        options,
        'Failed to load products. Please try again.'
    );

    const products = Array.isArray(data?.products)
        ? data.products.map(normalizeCatalogProduct).filter(Boolean)
        : [];

    const pagination = data?.pagination || {
        page: params.page || 1,
        limit: params.limit || 12,
        totalProducts: products.length,
        totalPages: products.length > 0 ? 1 : 0,
        hasNextPage: false,
        hasPrevPage: false
    };

    return {
        products,
        pagination
    };
};

/**
 * Fetches a single active product from GET /api/products/:id.
 */
export const fetchProductById = async (productId, options = {}) => {
    const cleanId =
        typeof productId === 'string'
            ? productId.trim()
            : productId !== undefined && productId !== null
              ? String(productId).trim()
              : '';

    if (!cleanId) {
        const error = new Error('Invalid product ID');
        error.status = 400;
        throw error;
    }

    const data = await requestProductApi(
        `/${encodeURIComponent(cleanId)}`,
        options,
        'Failed to load product details. Please try again.'
    );

    const product = normalizeCatalogProduct(data?.product);
    if (!product) {
        const error = new Error('Product not found');
        error.status = 404;
        throw error;
    }

    return { product };
};
