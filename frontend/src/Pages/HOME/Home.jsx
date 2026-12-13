import '../HOME/Home.css';
import Productcard from '../../Components/Productcard';
import CatalogStatus from '../../Components/CatalogStatus';
import { useNavigate } from 'react-router-dom';
import { useProductCatalog } from '../../utils/useProductCatalog';

const Home = () => {

    const navigate = useNavigate();
    const {
        products: homeProducts,
        loading,
        error,
        refetch
    } = useProductCatalog({ collection: 'home', limit: 12 });

    const openMen = () => {
        navigate('/men')
    }

    const openWomen = () => {
        navigate('/women')
    }

    const openAccessories = ()=> {
        navigate('/accessories')
    }

    const openShoes = ()=> {
        navigate('/shoes')
    }

    return (
        <div className="home">

            {/* Hero Section */}
            <section className="hero-section">

                <div className="hero-content">
                    <p>H&B Fashion Collection</p>

                    <h1>
                        Fashion <br />
                        <span>For Everyone</span>
                    </h1>

                    {/* <span>
                        Elevate your wardrobe with our exclusive
                        fashion collection.
                    </span> */}

                    <p className='para'>Men | Women | Accessories</p>

                    <button onClick={openMen}>SHOP NOW</button>
                </div>

            </section>

            {/* Featured Categories */}
            <section className="categories-section">

                <div className="section-heading">
                    <p>EXPLORE OUR COLLECTION</p>
                    <h2>Shop By Category</h2>
                </div>

                <div className="categories-container">

                    <div className="category-card">
                        <img src="/images/menimg.png" alt="Men Fashion" />
                        <div className="category-content">
                            <h3>Men</h3>
                            <button onClick={openMen}>SHOP NOW</button>
                        </div>
                    </div>

                    <div className="category-card">
                        <img src="/images/womenimg.png" alt="Women Fashion" />
                        <div className="category-content">
                            <h3>Women</h3>
                            <button onClick={openWomen}>SHOP NOW</button>
                        </div>
                    </div>

                    <div className="category-card">
                        <img src="/images/acceesories.png" alt="Accessories" />
                        <div className="category-content">
                            <h3>Accessories</h3>
                            <button onClick={openAccessories}>SHOP NOW</button>
                        </div>
                    </div>

                    <div className="category-card">
                        <img src="/images/shoes.png" alt="Footwear" />
                        <div className="category-content">
                            <h3>Shoes</h3>
                            <button onClick={openShoes}>SHOP NOW</button>
                        </div>
                    </div>

                </div>

            </section>


            {/* Trending Products */}
            {loading ? (
                <CatalogStatus
                    variant="loading"
                    title="Loading Featured Products..."
                    message="Fetching our curated H&B Fashion highlights."
                />
            ) : error ? (
                <CatalogStatus
                    variant="error"
                    title="Unable to Load Featured Products"
                    message={error}
                    onRetry={refetch}
                />
            ) : homeProducts.length > 0 ? (
                <div className="products-container">
                    {homeProducts.map((product) => (
                        <Productcard
                            key={product.id}
                            product={product}
                        />
                    ))}
                </div>
            ) : (
                <CatalogStatus
                    variant="empty"
                    title="No Featured Products Available"
                    message="Check back soon for new arrivals."
                />
            )}

        </div>
    );
};

export default Home;
