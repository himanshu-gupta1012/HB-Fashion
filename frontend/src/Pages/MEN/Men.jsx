import '../MEN/Men.css';
import { useState } from 'react';
import Productcard from '../../Components/Productcard';
import CatalogStatus from '../../Components/CatalogStatus';
import { useProductCatalog } from '../../utils/useProductCatalog';

const Men = () => {

    const [selectedCategory, setSelectedCategory] = useState('All');
    const [sortOrder, setSortOrder] = useState('default');

    const {
        products: filteredProducts,
        loading,
        error,
        refetch
    } = useProductCatalog({
        collection: 'men',
        category: selectedCategory,
        sort: sortOrder,
        limit: 50
    });

    return (
        <div className="men-page">

            {/* Men Hero Section */}
            <section className="men-hero">
                <div className="men-hero-content">
                    <p>H&B FASHION COLLECTION</p>
                    <h1>MEN'S <span>STYLE</span></h1>
                    <h3>Upgrade Your Everyday Look</h3>
                    <p>Discover the latest trends in men's fashion.</p>
                    <button onClick={() =>
                        document.getElementById('men-products').scrollIntoView({
                            behavior: 'smooth'
                        })
                    }>
                        SHOP COLLECTION
                    </button>
                </div>
            </section>

            {/* Men Categories */}
            <section className="men-categories">
                <p className="men-subtitle">EXPLORE YOUR STYLE</p>
                <h2>Men's Collection</h2>

                <div className="men-filter-buttons">
                    {['All', 'T-Shirts', 'Shirts', 'Jeans', 'Jackets', 'Combo', 'Shoes'].map((category) => (
                        <button
                            key={category}
                            className={selectedCategory === category ? 'active' : ''}
                            onClick={() => setSelectedCategory(category)}
                        >
                            {category}
                        </button>
                    ))}
                </div>
            </section>

            {/* Products Section */}
            <section className="men-products-section" id="men-products">

                <div className="men-products-heading">
                    <div>
                        <h2>Shop Men's Fashion</h2>
                        <p>
                            {loading
                                ? 'Loading products...'
                                : `${filteredProducts.length} Trending Products Available`}
                        </p>
                    </div>

                    <select
                        aria-label="Sort men's products"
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
                        title="Loading Men's Collection..."
                    />
                ) : error ? (
                    <CatalogStatus
                        variant="error"
                        title="Unable to Load Men's Collection"
                        message={error}
                        onRetry={refetch}
                    />
                ) : filteredProducts.length > 0 ? (
                    <div className="men-products-container">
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
                        message="No men's products match the selected category."
                        actionLabel={selectedCategory !== 'All' ? 'View All Men' : undefined}
                        onAction={
                            selectedCategory !== 'All'
                                ? () => setSelectedCategory('All')
                                : undefined
                        }
                    />
                )}

            </section>

        </div>
    );
};

export default Men;
