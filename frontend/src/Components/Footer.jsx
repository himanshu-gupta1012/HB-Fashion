import { Link } from 'react-router-dom';
import {
    FiFacebook,
    FiInstagram,
    FiMail,
    FiMapPin,
    FiPhone,
    FiTwitter,
    FiYoutube
} from 'react-icons/fi';
import './Footer.css';

const Footer = () => {
    const currentYear = new Date().getFullYear();

    return (
        <footer className="footer">
            <div className="footer-container">
                <div className="footer-brand">
                    <Link to="/" className="footer-logo">
                        H&amp;B <span>FASHION</span>
                    </Link>
                    <p className="footer-tagline">
                        Curated contemporary fashion, footwear, and everyday essentials designed
                        for effortless style and comfort across India.
                    </p>

                    <div className="footer-socials" aria-label="Social Media Links">
                        <a
                            href="https://www.instagram.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Instagram"
                        >
                            <FiInstagram />
                        </a>
                        <a
                            href="https://www.facebook.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Facebook"
                        >
                            <FiFacebook />
                        </a>
                        <a
                            href="https://x.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Twitter"
                        >
                            <FiTwitter />
                        </a>
                        <a
                            href="https://www.youtube.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="YouTube"
                        >
                            <FiYoutube />
                        </a>
                    </div>
                </div>

                <div className="footer-column">
                    <h3>Shop</h3>
                    <ul>
                        <li><Link to="/">Home</Link></li>
                        <li><Link to="/men">Men&apos;s Collection</Link></li>
                        <li><Link to="/women">Women&apos;s Collection</Link></li>
                        <li><Link to="/shoes">Shoes</Link></li>
                        <li><Link to="/accessories">Accessories</Link></li>
                    </ul>
                </div>

                <div className="footer-column">
                    <h3>Customer Service</h3>
                    <ul>
                        <li><Link to="/cart">Shopping Bag</Link></li>
                        <li><Link to="/my-orders">My Orders</Link></li>
                        <li><Link to="/checkout">Checkout</Link></li>
                        <li><Link to="/contact">Contact Us</Link></li>
                        <li><Link to="/login">Sign In</Link></li>
                    </ul>
                </div>

                <div className="footer-column">
                    <h3>Contact</h3>
                    <ul className="footer-contact-list">
                        <li>
                            <FiMail aria-hidden="true" />
                            <a href="mailto:support@hbfashion.com">support@hbfashion.com</a>
                        </li>
                        <li>
                            <FiPhone aria-hidden="true" />
                            <a href="tel:+919876543210">+91 98765 43210</a>
                        </li>
                        <li>
                            <FiMapPin aria-hidden="true" />
                            <span>Lucknow, Uttar Pradesh, India</span>
                        </li>
                    </ul>
                </div>
            </div>

            <div className="footer-bottom">
                <p>&copy; {currentYear} H&amp;B Fashion. All rights reserved.</p>
                <p className="footer-bottom-note">Free standard delivery &amp; Cash on Delivery across India</p>
            </div>
        </footer>
    );
};

export default Footer;
