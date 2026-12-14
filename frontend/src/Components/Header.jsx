import './Header.css';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
    FiSearch,
    FiUser,
    FiShoppingBag,
    FiHeart,
    FiX
} from 'react-icons/fi';

import { useEffect, useRef, useState } from 'react';
import { useCart } from '../Context/useCart';
import { useAuth } from '../Context/useAuth';
import { useWishlist } from '../Context/useWishlist';
import { buildProductsSearchUrl } from '../utils/productSearch';

const Header = () => {
    const [showProfile, setShowProfile] = useState(false);
    const [showSearch, setShowSearch] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const headerRef = useRef(null);
    const searchInputRef = useRef(null);

    const { cartCount } = useCart();
    const { wishlistCount } = useWishlist();
    const { user, isAuthenticated, isLoggingOut, logout, clearLoggingOut } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const isLoginPage = location.pathname === '/login';
    const accountLabel = user?.name?.trim()?.split(/\s+/)[0] || 'Account';

    useEffect(() => {
        if (isLoggingOut && !isAuthenticated && location.pathname === '/') {
            clearLoggingOut();
        }
    }, [isLoggingOut, isAuthenticated, location.pathname, clearLoggingOut]);

    useEffect(() => {
        if (!showProfile) return undefined;

        const handleOutsidePointerDown = (event) => {
            if (headerRef.current && !headerRef.current.contains(event.target)) {
                setShowProfile(false);
            }
        };

        const handleEscapeKey = (event) => {
            if (event.key === 'Escape') {
                setShowProfile(false);
            }
        };

        document.addEventListener('mousedown', handleOutsidePointerDown);
        document.addEventListener('touchstart', handleOutsidePointerDown);
        document.addEventListener('keydown', handleEscapeKey);

        return () => {
            document.removeEventListener('mousedown', handleOutsidePointerDown);
            document.removeEventListener('touchstart', handleOutsidePointerDown);
            document.removeEventListener('keydown', handleEscapeKey);
        };
    }, [showProfile]);

    useEffect(() => {
        if (!showSearch) return undefined;

        const focusTimer = setTimeout(() => {
            searchInputRef.current?.focus();
        }, 0);

        const handleOutsidePointerDown = (event) => {
            if (headerRef.current && !headerRef.current.contains(event.target)) {
                setShowSearch(false);
            }
        };

        const handleEscapeKey = (event) => {
            if (event.key === 'Escape') {
                setShowSearch(false);
            }
        };

        document.addEventListener('mousedown', handleOutsidePointerDown);
        document.addEventListener('touchstart', handleOutsidePointerDown);
        document.addEventListener('keydown', handleEscapeKey);

        return () => {
            clearTimeout(focusTimer);
            document.removeEventListener('mousedown', handleOutsidePointerDown);
            document.removeEventListener('touchstart', handleOutsidePointerDown);
            document.removeEventListener('keydown', handleEscapeKey);
        };
    }, [showSearch]);

    const handleToggleSearch = () => {
        setShowProfile(false);
        setShowSearch((prev) => {
            const nextOpen = !prev;
            if (nextOpen && location.pathname === '/products') {
                const urlQ = new URLSearchParams(location.search).get('q') || '';
                setSearchQuery(urlQ);
            }
            return nextOpen;
        });
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        const targetUrl = buildProductsSearchUrl(searchQuery);
        setShowSearch(false);
        setShowProfile(false);
        navigate(targetUrl);
    };

    const handleAuthNavigation = () => {
        setShowProfile(false);
        setShowSearch(false);
        if (isLoginPage) {
            navigate('/signup', { state: null });
        } else {
            navigate('/login', { state: null });
        }
    };

    const handleLogout = () => {
        setShowProfile(false);
        setShowSearch(false);
        logout();
        navigate('/', { replace: true, state: null });
    };

    return (
        <header className="header" ref={headerRef}>
            <div className="header-container">

                <div className="logo">
                    H&B <span>FASHION</span>
                </div>

                <nav className="navbar">
                    <NavLink to="/" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Home</NavLink>
                    <NavLink to="/men" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Men</NavLink>
                    <NavLink to="/women" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Women</NavLink>
                    <NavLink to="/accessories" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Accessories</NavLink>
                    <NavLink to="/shoes" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Shoes</NavLink>
                    <NavLink to="/contact" onClick={() => { setShowProfile(false); setShowSearch(false); }}>Contact</NavLink>
                </nav>

                <div className="header-icons">

                    <button
                        type="button"
                        className={`header-icon-btn${showSearch ? ' is-active' : ''}`}
                        onClick={handleToggleSearch}
                        aria-label="Toggle product search"
                        aria-expanded={showSearch}
                    >
                        <FiSearch />
                    </button>

                    {/* Profile Icon and Dropdown */}
                    <div className="profile-wrapper">
                        <button
                            type="button"
                            className={`header-icon-btn profile-trigger${showProfile ? ' is-active' : ''}`}
                            onClick={() => {
                                setShowSearch(false);
                                setShowProfile((prev) => !prev);
                            }}
                            aria-label={
                                isAuthenticated
                                    ? `Account menu (${accountLabel})`
                                    : 'Account menu'
                            }
                            aria-expanded={showProfile}
                            aria-controls="header-profile-dropdown"
                        >
                            <FiUser className="profile-icon" aria-hidden="true" />
                        </button>

                        {showProfile && (
                            <div
                                id="header-profile-dropdown"
                                className="profile-dropdown"
                                role="region"
                                aria-label="Account options"
                            >

                                {isAuthenticated ? (
                                    <>
                                        <div className="profile-info">
                                            <h3>{user?.name || 'Account'}</h3>
                                            <p>{user?.email}</p>
                                        </div>

                                        <hr />

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/profile');
                                            }}
                                        >
                                            My Profile
                                        </button>

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/my-orders');
                                            }}
                                        >
                                            My Orders
                                        </button>

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/cart');
                                            }}
                                        >
                                            My Cart
                                        </button>

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/checkout');
                                            }}
                                        >
                                            Checkout
                                        </button>

                                        <button onClick={handleLogout}>
                                            Logout
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <div className="profile-info">
                                            <h3>Guest Account</h3>
                                            <p>Sign in to your H&amp;B Fashion account</p>
                                        </div>

                                        <hr />

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/login', { state: null });
                                            }}
                                        >
                                            Sign In
                                        </button>

                                        <button
                                            onClick={() => {
                                                setShowProfile(false);
                                                navigate('/signup');
                                            }}
                                        >
                                            Create Account
                                        </button>
                                    </>
                                )}

                            </div>
                        )}
                    </div>

                    {/* Account / Sign In / Sign Up */}
                    {isAuthenticated ? (
                        <button
                            type="button"
                            className="signup-btn"
                            onClick={() => {
                                setShowSearch(false);
                                setShowProfile((prev) => !prev);
                            }}
                            aria-expanded={showProfile}
                            aria-controls="header-profile-dropdown"
                            title={user?.name || 'Account'}
                            style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                        >
                            {accountLabel}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="signup-btn"
                            onClick={handleAuthNavigation}
                        >
                            {isLoginPage ? 'Sign Up' : 'Sign In'}
                        </button>
                    )}

                    <button
                        type="button"
                        className="header-icon-btn wishlist-icon"
                        onClick={() => {
                            setShowProfile(false);
                            setShowSearch(false);
                            navigate('/wishlist');
                        }}
                        aria-label={`Wishlist (${wishlistCount} ${wishlistCount === 1 ? 'item' : 'items'})`}
                    >
                        <FiHeart aria-hidden="true" />
                        <span aria-hidden="true">{wishlistCount}</span>
                    </button>

                    {/* Cart Link */}
                    <Link
                        to="/cart"
                        className="header-icon-btn cart-icon"
                        onClick={() => {
                            setShowProfile(false);
                            setShowSearch(false);
                        }}
                        aria-label={`Shopping bag (${cartCount} ${cartCount === 1 ? 'item' : 'items'})`}
                    >
                        <FiShoppingBag aria-hidden="true" />
                        <span aria-hidden="true">{cartCount}</span>
                    </Link>

                </div>

            </div>

            {showSearch && (
                <div className="header-search-bar">
                    <form
                        className="header-search-form"
                        onSubmit={handleSearchSubmit}
                        role="search"
                        aria-label="Global product search"
                    >
                        <FiSearch className="header-search-input-icon" aria-hidden="true" />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search products by name or category..."
                            aria-label="Search products"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                className="header-search-clear"
                                onClick={() => {
                                    setSearchQuery('');
                                    searchInputRef.current?.focus();
                                }}
                                aria-label="Clear search query"
                            >
                                <FiX aria-hidden="true" />
                            </button>
                        )}
                        <button type="submit" className="header-search-submit">
                            Search
                        </button>
                        <button
                            type="button"
                            className="header-search-close"
                            onClick={() => setShowSearch(false)}
                            aria-label="Close search bar"
                        >
                            <FiX aria-hidden="true" />
                        </button>
                    </form>
                </div>
            )}
        </header>
    );
};

export default Header;
