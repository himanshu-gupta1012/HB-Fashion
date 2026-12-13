import { Link, useNavigate } from 'react-router-dom';
import { FiCompass, FiHome } from 'react-icons/fi';
import './NotFound.css';

const NotFound = () => {
    const navigate = useNavigate();

    return (
        <div className="not-found-page">
            <div className="not-found-card">
                <span className="not-found-kicker">H&amp;B FASHION</span>

                <div className="not-found-code" aria-hidden="true">
                    404
                </div>

                <h1>Page Not Found</h1>

                <p className="not-found-message">
                    The page you are looking for might have been moved, renamed, or does not
                    exist. Let&apos;s get you back to exploring our latest collections.
                </p>

                <div className="not-found-actions">
                    <button
                        type="button"
                        className="not-found-home-btn"
                        onClick={() => navigate('/')}
                    >
                        <FiHome aria-hidden="true" />
                        <span>Go Home</span>
                    </button>

                    <Link to="/men" className="not-found-browse-link">
                        <FiCompass aria-hidden="true" />
                        <span>Shop Collections</span>
                    </Link>
                </div>

                <div className="not-found-quick-links">
                    <Link to="/men">Men</Link>
                    <Link to="/women">Women</Link>
                    <Link to="/shoes">Shoes</Link>
                    <Link to="/accessories">Accessories</Link>
                    <Link to="/contact">Contact</Link>
                </div>
            </div>
        </div>
    );
};

export default NotFound;
