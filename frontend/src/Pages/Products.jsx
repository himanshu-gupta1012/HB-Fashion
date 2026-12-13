import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FiChevronLeft, FiChevronRight, FiSearch, FiX } from 'react-icons/fi';
import Productcard from '../Components/Productcard';
import CatalogStatus from '../Components/CatalogStatus';
import { useProductCatalog } from '../utils/useProductCatalog';
import './Products.css';

const COLLECTION_FILTERS = [
    { value: '', label: 'All Collections' },
    { value: 'home', label: 'Featured' },
    { value: 'men', label: 'Men' },
    { value: 'women', label: 'Women' },
    { value: 'accessories', label: 'Accessories' },
    { value: 'shoes', label: 'Shoes' }
];

const PRODUCTS_PER_PAGE = 12;

const Products = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const [sortOrder, setSortOrder] = useState('default');

    const query = searchParams.get('q') || '';
    const trimmedQuery = query.trim();
    const activeCollection = (searchParams.get('collection') || '').trim().toLowerCase();
    const rawPage = Number(searchParams.get('page'));
    const currentPage = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

    const {
        products: filteredProducts,
        pagination,
        loading,
        error,
        refetch
    } = useProductCatalog(
        {
            page: currentPage,
            limit: PRODUCTS_PER_PAGE,
            collection: activeCollection,
            q: query,
            sort: sortOrder
        },
        { debounceMs: 200 }
    );

    const updateParams = (updates, { replace = true } = {}) => {
        const nextParams = new URLSearchParams(searchParams);

        if (updates.q !== undefined) {
            if (updates.q.trim()) {
                nextParams.set('q', updates.q);
            } else {
                nextParams.delete('q');
            }
        }

        if (updates.collection !== undefined) {
            if (updates.collection) {
                nextParams.set('collection', updates.collection);
            } else {
                nextParams.delete('collection');
            }
        }

        if (updates.page !== undefined) {
            if (updates.page > 1) {
                nextParams.set('page', String(updates.page));
            } else {
                nextParams.delete('page');
            }
        }

        setSearchParams(nextParams, { replace });
    };

    const handleFormSubmit = (e) => {
        e.preventDefault();
        updateParams({ q: trimmedQuery, page: 1 }, { replace: false });
    };

    const handleClearSearch = () => {
        setSearchParams({}, { replace: false });
    };

    const handlePageChange = (nextPage) => {
        if (nextPage < 1 || (pagination.totalPages && nextPage > pagination.totalPages)) {
            return;
        }
        updateParams({ page: nextPage }, { replace: false });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const pageNumbers = Array.from(
        { length: pagination.totalPages || 0 },
        (_, index) => index + 1
    );

    return (
        <div className="products-page">
            <div className="products-wrapper">
                <div className="products-search-header">
                    <span className="products-kicker">H&amp;B FASHION</span>
                    <h1>
                        {trimmedQuery
                            ? `Search Results for "${trimmedQuery}"`
                            : 'Explore All Products'}
                    </h1>

                    <form
                        className="products-search-form"
                        onSubmit={handleFormSubmit}
                        role="search"
                        aria-label="Search H&B Fashion products"
                    >
                        <div className="products-search-input-wrap">
                            <FiSearch className="products-search-icon" aria-hidden="true" />
                            <input
                                type="text"
                                value={query}
                                onChange={(e) =>
                                    updateParams({ q: e.target.value, page: 1 }, { replace: true })
                                }
                                placeholder="Search by product name or category (e.g., shirt, dress, sneakers, watch)..."
                                aria-label="Search products"
                            />
                            {query && (
                                <button
                                    type="button"
                                    className="products-clear-inline"
                                    onClick={() => updateParams({ q: '', page: 1 }, { replace: false })}
                                    aria-label="Clear search"
                                >
                                    <FiX aria-hidden="true" />
                                </button>
                            )}
                        </div>

                        <button type="submit" className="products-search-submit">
                            Search
                        </button>
                    </form>

                    <div className="products-collection-filters" role="group" aria-label="Filter by collection">
                        {COLLECTION_FILTERS.map((col) => (
                            <button
                                key={col.value || 'all'}
                                type="button"
                                className={activeCollection === col.value ? 'active' : ''}
                                onClick={() =>
                                    updateParams({ collection: col.value, page: 1 }, { replace: false })
                                }
                            >
                                {col.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="products-toolbar">
                    <div className="products-result-meta">
                        <p className="products-result-count">
                            {loading
                                ? 'Loading products...'
                                : `${pagination.totalProducts} ${
                                      pagination.totalProducts === 1 ? 'product' : 'products'
                                  } ${trimmedQuery || activeCollection ? 'found' : 'available'}`}
                        </p>

                        {(trimmedQuery || activeCollection) && (
                            <button
                                type="button"
                                className="products-clear-link"
                                onClick={handleClearSearch}
                            >
                                Clear Filters
                            </button>
                        )}
                    </div>

                    <select
                        className="products-sort-select"
                        aria-label="Sort products"
                        value={sortOrder}
                        onChange={(e) => {
                            setSortOrder(e.target.value);
                            if (currentPage !== 1) {
                                updateParams({ page: 1 }, { replace: true });
                            }
                        }}
                    >
                        <option value="default">Sort By</option>
                        <option value="low-to-high">Price: Low to High</option>
                        <option value="high-to-low">Price: High to Low</option>
                    </select>
                </div>

                {loading ? (
                    <CatalogStatus
                        variant="loading"
                        title="Loading Products..."
                        message="Fetching matching products from H&B Fashion."
                    />
                ) : error ? (
                    <CatalogStatus
                        variant="error"
                        title="Unable to Load Products"
                        message={error}
                        onRetry={refetch}
                    />
                ) : filteredProducts.length > 0 ? (
                    <>
                        <div className="products-grid">
                            {filteredProducts.map((product) => (
                                <Productcard key={product.id} product={product} />
                            ))}
                        </div>

                        {pagination.totalPages > 1 && (
                            <nav className="products-pagination" aria-label="Product pages">
                                <button
                                    type="button"
                                    className="products-page-btn"
                                    disabled={!pagination.hasPrevPage}
                                    onClick={() => handlePageChange(currentPage - 1)}
                                >
                                    <FiChevronLeft aria-hidden="true" />
                                    <span>Previous</span>
                                </button>

                                <div className="products-page-numbers">
                                    {pageNumbers.map((pageNum) => (
                                        <button
                                            key={pageNum}
                                            type="button"
                                            className={`products-page-num${
                                                pageNum === currentPage ? ' active' : ''
                                            }`}
                                            aria-current={pageNum === currentPage ? 'page' : undefined}
                                            onClick={() => handlePageChange(pageNum)}
                                        >
                                            {pageNum}
                                        </button>
                                    ))}
                                </div>

                                <button
                                    type="button"
                                    className="products-page-btn"
                                    disabled={!pagination.hasNextPage}
                                    onClick={() => handlePageChange(currentPage + 1)}
                                >
                                    <span>Next</span>
                                    <FiChevronRight aria-hidden="true" />
                                </button>
                            </nav>
                        )}
                    </>
                ) : (
                    <div className="products-empty-state">
                        <div className="products-empty-icon">
                            <FiSearch aria-hidden="true" />
                        </div>
                        <h2>No Products Found</h2>
                        <p>
                            {trimmedQuery
                                ? `We could not find any products matching "${trimmedQuery}".`
                                : 'No products match the selected filters.'}{' '}
                            Try a different keyword or browse our collections below.
                        </p>
                        <button
                            type="button"
                            className="products-empty-clear-btn"
                            onClick={handleClearSearch}
                        >
                            Clear Search &amp; View All Products
                        </button>
                        <div className="products-empty-links">
                            <Link to="/men">Men</Link>
                            <Link to="/women">Women</Link>
                            <Link to="/shoes">Shoes</Link>
                            <Link to="/accessories">Accessories</Link>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Products;
