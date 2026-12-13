import { useState } from "react";
import Productcard from "../../Components/Productcard";
import CatalogStatus from "../../Components/CatalogStatus";
import "./Accessories.css";
import { useProductCatalog } from "../../utils/useProductCatalog";

const ACCESSORIES_CATEGORIES = [
  "All",
  "Wallet",
  "Sunglasses",
  "Watch",
  "Belt",
  "Handbag",
  "Bracelet",
  "Cap",
  "Bag"
];

const Accessories = () => {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortOrder, setSortOrder] = useState("default");

  const categories = ACCESSORIES_CATEGORIES;

  const {
    products: filteredProducts,
    loading,
    error,
    refetch
  } = useProductCatalog({
    collection: "accessories",
    category: selectedCategory,
    sort: sortOrder,
    limit: 50
  });

  const scrollToProducts = () => {
    document
      .getElementById("accessories-products")
      ?.scrollIntoView({
        behavior: "smooth"
      });
  };

  return (
    <section className="accessories-page">

        {/* Accessories Hero Section */}
        <div className="accessories-hero">
          <div className="accessories-hero-content">

            <p>H&B FASHION COLLECTION</p>

            <h1>
              ACCESSORIES <span>STYLE</span>
            </h1>

            <h3>
              Elevate Your Everyday Look
            </h3>

            <p>
              Complete Your Look with Stylish Essentials.
            </p>

            <button onClick={scrollToProducts}>
              SHOP COLLECTION
            </button>

          </div>
        </div>

        {/* Accessories Heading */}
        <div className="accessories-heading">
          <div>
            <h2>All Accessories</h2>
            <p>
              {loading
                ? "Loading products..."
                : `${filteredProducts.length} Trending Products Available`}
            </p>
          </div>

          <select
            aria-label="Sort accessories products"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          >
            <option value="default">Sort By</option>
            <option value="low-to-high">Price: Low to High</option>
            <option value="high-to-low">Price: High to Low</option>
          </select>
        </div>

        {/* Category Filter Buttons */}
        <div className="accessories-filter-buttons">
          {categories.map((category) => (
            <button
              key={category}
              className={
                selectedCategory === category ? "active" : ""
              }
              onClick={() => setSelectedCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {/* Products */}
        {loading ? (
          <CatalogStatus
            variant="loading"
            title="Loading Accessories..."
          />
        ) : error ? (
          <CatalogStatus
            variant="error"
            title="Unable to Load Accessories"
            message={error}
            onRetry={refetch}
          />
        ) : filteredProducts.length > 0 ? (
          <div
            className="accessories-products"
            id="accessories-products"
          >
            {filteredProducts.map((item) => (
              <Productcard
                key={item.id}
                product={item}
              />
            ))}
          </div>
        ) : (
          <CatalogStatus
            variant="empty"
            title="No Products Found"
            message="No accessories match the selected category."
            actionLabel={selectedCategory !== "All" ? "View All Accessories" : undefined}
            onAction={
              selectedCategory !== "All"
                ? () => setSelectedCategory("All")
                : undefined
            }
          />
        )}

      </section>
  );
};

export default Accessories;
