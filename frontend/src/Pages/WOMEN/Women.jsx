import { useState } from 'react';
import '../WOMEN/Women.css';
import Productcard from '../../Components/Productcard';
import CatalogStatus from '../../Components/CatalogStatus';
import { useProductCatalog } from '../../utils/useProductCatalog';

const Women = () => {

    const [activeCategory, setActiveCategory] = useState('All');
    const [sortOrder, setSortOrder] = useState('default');

    const categories = [
        'All',
        'Dresses',
        'Tops',
        'Jeans',
        'Kurtis',
        'Blazar',
        'Lehenga',
        'Shoes'
    ];

    const {
        products: filteredProducts,
        loading,
        error,
        refetch
    } = useProductCatalog({
        collection: 'women',
        category: activeCategory,
        sort: sortOrder,
        limit: 50
    });

    return (
        <div className="women-page">

            {/* Women Hero Section */}
            <section className="women-hero">
                <div className="women-hero-content">

                    <p>H&B FASHION COLLECTION</p>

                    <h1>
                        WOMEN'S <span>STYLE</span>
                    </h1>

                    <h3>Discover Your Style</h3>

                    <p>
                        Explore the latest trends in women's fashion.
                    </p>

                    <button
                        onClick={() =>
                            document.getElementById('women-products')
                                .scrollIntoView({
                                    behavior: 'smooth'
                                })
                        }
                    >
                        SHOP COLLECTION
                    </button>

                </div>
            </section>

            {/* Women Categories */}
            <section className="women-categories">

                <p className="women-subtitle">
                    EXPLORE YOUR STYLE
                </p>

                <h2>Women's Collection</h2>

                <div className="women-filter-buttons">

                    {categories.map((category) => (
                        <button
                            key={category}
                            className={
                                activeCategory === category
                                    ? 'active'
                                    : ''
                            }
                            onClick={() => setActiveCategory(category)}
                        >
                            {category}
                        </button>
                    ))}

                </div>
            </section>

            {/* Women Products Section */}
            <section
                className="women-products-section"
                id="women-products"
            >

                <div className="women-products-heading">

                    <div>
                        <h2>Shop Women's Fashion</h2>

                        <p>
                            {loading
                                ? 'Loading products...'
                                : `${filteredProducts.length} Trending Products Available`}
                        </p>
                    </div>

                    <select
                        aria-label="Sort women's products"
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value)}
                    >
                        <option value="default">Sort By</option>
                        <option value="low-to-high">Price: Low to High</option>
                        <option value="high-to-low">Price: High to Low</option>
                    </select>

                </div>

                {loading ? (
                    <CatalogStatus
                        variant="loading"
                        title="Loading Women's Collection..."
                    />
                ) : error ? (
                    <CatalogStatus
                        variant="error"
                        title="Unable to Load Women's Collection"
                        message={error}
                        onRetry={refetch}
                    />
                ) : filteredProducts.length > 0 ? (
                    <div className="women-products-container">
                        {filteredProducts.map((product) => (
                            <Productcard
                                key={product.id}
                                product={product}
                            />
                        ))}
                    </div>
                ) : (
                    <CatalogStatus
                        variant="empty"
                        title="No Products Found"
                        message="No women's products match the selected category."
                        actionLabel={activeCategory !== 'All' ? 'View All Women' : undefined}
                        onAction={
                            activeCategory !== 'All'
                                ? () => setActiveCategory('All')
                                : undefined
                        }
                    />
                )}

            </section>

        </div>
    );
};

export default Women;
