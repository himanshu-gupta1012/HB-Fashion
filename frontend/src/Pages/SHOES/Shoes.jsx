import '../SHOES/Shoes.css';
import { useState } from 'react';
import Productcard from '../../Components/Productcard';
import CatalogStatus from '../../Components/CatalogStatus';
import { useProductCatalog } from '../../utils/useProductCatalog';

const Shoes = () => {

    const [selectedCategory, setSelectedCategory] = useState('All');
    const [sortOrder, setSortOrder] = useState('default');

    const categories = [
        'All',
        'Sneakers',
        'Running',
        'Loafers',
        'Boots',
        'Formal'
    ];

    const {
        products: filteredProducts,
        loading,
        error,
        refetch
    } = useProductCatalog({
        collection: 'shoes',
        category: selectedCategory,
        sort: sortOrder,
        limit: 50
    });

    return (
        <div className="shoes-page">

            {/* Shoes Hero Section */}
            <section className="shoes-hero">
                <div className="shoes-hero-content">
                    <p>H&B FASHION COLLECTION</p>
                    <h1>SHOES <span>STYLE</span></h1>
                    <h3>Step Into Everyday Comfort</h3>
                    <p>Discover the latest trends in premium footwear.</p>
                    <button onClick={() =>
                        document.getElementById('shoes-products').scrollIntoView({
                            behavior: 'smooth'
                        })
                    }>
                        SHOP COLLECTION
                    </button>
                </div>
            </section>

            {/* Shoes Categories */}
            <section className="shoes-categories">
                <p className="shoes-subtitle">EXPLORE YOUR STYLE</p>
                <h2>Shoes Collection</h2>

                <div className="shoes-filter-buttons">
                    {categories.map((category) => (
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
            <section className="shoes-products-section" id="shoes-products">

                <div className="shoes-products-heading">
                    <div>
                        <h2>Shop Shoes Collection</h2>
                        <p>
                            {loading
                                ? 'Loading products...'
                                : `${filteredProducts.length} Trending Products Available`}
                        </p>
                    </div>

                    <select
                        aria-label="Sort shoes products"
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
                        title="Loading Shoes Collection..."
                    />
                ) : error ? (
                    <CatalogStatus
                        variant="error"
                        title="Unable to Load Shoes Collection"
                        message={error}
                        onRetry={refetch}
                    />
                ) : filteredProducts.length > 0 ? (
                    <div className="shoes-products-container">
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
                        message="No footwear products match the selected category."
                        actionLabel={selectedCategory !== 'All' ? 'View All Shoes' : undefined}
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

export default Shoes;
