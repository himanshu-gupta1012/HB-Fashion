import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchProducts } from './productApi';

const EMPTY_PAGINATION = {
    page: 1,
    limit: 12,
    totalProducts: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false
};

/**
 * Reusable hook to fetch products from GET /api/products with abort safety,
 * optional search debouncing, loading, error, and manual retry support.
 */
export const useProductCatalog = (
    { page = 1, limit = 12, collection = '', category = '', q = '', sort = 'default' } = {},
    { debounceMs = 0 } = {}
) => {
    const [products, setProducts] = useState([]);
    const [pagination, setPagination] = useState(EMPTY_PAGINATION);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [reloadTick, setReloadTick] = useState(0);
    const abortControllerRef = useRef(null);

    const refetch = useCallback(() => {
        setReloadTick((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let active = true;
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        const run = async () => {
            setLoading(true);
            setError('');

            try {
                const result = await fetchProducts(
                    { page, limit, collection, category, q, sort },
                    { signal: controller.signal }
                );
                if (!active) return;

                setProducts(result.products);
                setPagination(result.pagination);
            } catch (err) {
                if (!active || err?.name === 'AbortError') return;
                setError(err.message || 'Unable to load products. Please try again.');
            } finally {
                if (active && !controller.signal.aborted) {
                    setLoading(false);
                }
            }
        };

        let timerId = null;
        if (debounceMs > 0 && q.trim()) {
            timerId = setTimeout(run, debounceMs);
        } else {
            run();
        }

        return () => {
            active = false;
            if (timerId) clearTimeout(timerId);
            controller.abort();
        };
    }, [page, limit, collection, category, q, sort, debounceMs, reloadTick]);

    return {
        products,
        pagination,
        loading,
        error,
        refetch
    };
};
