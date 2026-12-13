import { Link, useNavigate } from 'react-router-dom';
import {
    FiArrowLeft,
    FiChevronRight,
    FiHeart,
    FiLogOut,
    FiMail,
    FiMapPin,
    FiPackage,
    FiPhone,
    FiUser
} from 'react-icons/fi';
import { useAuth } from '../../Context/useAuth';
import { useWishlist } from '../../Context/useWishlist';
import './Profile.css';

const getUserInitials = (name, email) => {
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (trimmedName) {
        const parts = trimmedName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
        }
        return parts[0].slice(0, 2).toUpperCase();
    }

    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    return trimmedEmail ? trimmedEmail[0].toUpperCase() : 'HB';
};

const Profile = () => {
    const { user, logout, clearLoggingOut } = useAuth();
    const { wishlistCount } = useWishlist();
    const navigate = useNavigate();

    const displayName = user?.name?.trim() || 'H&B Customer';
    const displayEmail = user?.email?.trim() || 'Not provided';
    const displayPhone = user?.phone?.trim() || '';
    const initials = getUserInitials(user?.name, user?.email);

    const handleLogout = () => {
        logout();
        clearLoggingOut();
        navigate('/login', { replace: true, state: null });
    };

    return (
        <div className="profile-page">
            <div className="profile-container">
                <div className="profile-top-bar">
                    <div>
                        <span className="profile-kicker">H&amp;B FASHION</span>
                        <h1>My Account</h1>
                    </div>

                    <Link to="/" className="profile-continue-link">
                        <FiArrowLeft aria-hidden="true" />
                        <span>Continue Shopping</span>
                    </Link>
                </div>

                <div className="profile-layout">
                    {/* Left Column: Profile Introduction & User Summary */}
                    <aside className="profile-sidebar">
                        <section className="profile-hero-card" aria-label="Account overview">
                            <div className="profile-avatar" aria-hidden="true">
                                {initials}
                            </div>

                            <div className="profile-hero-meta">
                                <span className="profile-member-badge">Signed In Member</span>
                                <h2>{displayName}</h2>
                                <p>{displayEmail}</p>
                            </div>
                        </section>
                    </aside>

                    {/* Right Column: Account Details & Actions */}
                    <div className="profile-main-column">
                        {/* 1. Personal Information */}
                        <section className="profile-card" aria-labelledby="profile-personal-heading">
                        <div className="profile-card-header">
                            <span className="profile-card-icon">
                                <FiUser aria-hidden="true" />
                            </span>
                            <div>
                                <h2 id="profile-personal-heading">Personal Information</h2>
                                <p>Your verified H&amp;B Fashion account details</p>
                            </div>
                        </div>

                        <dl className="profile-info-list">
                            <div className="profile-info-row">
                                <dt>
                                    <FiUser aria-hidden="true" />
                                    <span>Full Name</span>
                                </dt>
                                <dd>{displayName}</dd>
                            </div>

                            <div className="profile-info-row">
                                <dt>
                                    <FiMail aria-hidden="true" />
                                    <span>Email Address</span>
                                </dt>
                                <dd>{displayEmail}</dd>
                            </div>

                            {displayPhone && (
                                <div className="profile-info-row">
                                    <dt>
                                        <FiPhone aria-hidden="true" />
                                        <span>Phone Number</span>
                                    </dt>
                                    <dd>{displayPhone}</dd>
                                </div>
                            )}
                        </dl>
                    </section>

                    {/* 2 & 3. Quick Account Links: My Orders & My Wishlist */}
                    <section className="profile-card" aria-labelledby="profile-shortcuts-heading">
                        <div className="profile-card-header">
                            <span className="profile-card-icon">
                                <FiPackage aria-hidden="true" />
                            </span>
                            <div>
                                <h2 id="profile-shortcuts-heading">Orders &amp; Saved Items</h2>
                                <p>Access your order history and wishlist</p>
                            </div>
                        </div>

                        <div className="profile-menu-list">
                            <Link to="/my-orders" className="profile-menu-item">
                                <span className="profile-menu-item-icon">
                                    <FiPackage aria-hidden="true" />
                                </span>
                                <span className="profile-menu-item-body">
                                    <strong>My Orders</strong>
                                    <span>View order status, totals, and delivery details</span>
                                </span>
                                <FiChevronRight className="profile-menu-arrow" aria-hidden="true" />
                            </Link>

                            <Link to="/wishlist" className="profile-menu-item">
                                <span className="profile-menu-item-icon">
                                    <FiHeart aria-hidden="true" />
                                </span>
                                <span className="profile-menu-item-body">
                                    <strong>
                                        My Wishlist{' '}
                                        <span className="profile-count-pill">
                                            {wishlistCount}
                                        </span>
                                    </strong>
                                    <span>
                                        {wishlistCount === 0
                                            ? 'No saved items yet'
                                            : `${wishlistCount} saved ${
                                                  wishlistCount === 1 ? 'item' : 'items'
                                              } ready to shop`}
                                    </span>
                                </span>
                                <FiChevronRight className="profile-menu-arrow" aria-hidden="true" />
                            </Link>
                        </div>
                    </section>

                    {/* 4. Saved Addresses (Honest state: feature not present in backend/frontend) */}
                    <section className="profile-card" aria-labelledby="profile-addresses-heading">
                        <div className="profile-card-header">
                            <span className="profile-card-icon">
                                <FiMapPin aria-hidden="true" />
                            </span>
                            <div>
                                <h2 id="profile-addresses-heading">Saved Addresses</h2>
                                <p>Delivery address information</p>
                            </div>
                        </div>

                        <div className="profile-address-notice">
                            <p className="profile-address-status">No saved addresses</p>
                            <p className="profile-address-hint">
                                Saved address management is not available in this store yet. You can
                                enter your shipping address directly during checkout.
                            </p>
                        </div>
                    </section>

                    {/* 5. Logout */}
                    <section className="profile-card profile-logout-card" aria-labelledby="profile-session-heading">
                        <div className="profile-card-header">
                            <span className="profile-card-icon">
                                <FiLogOut aria-hidden="true" />
                            </span>
                            <div>
                                <h2 id="profile-session-heading">Account Session</h2>
                                <p>Sign out of your current H&amp;B Fashion session</p>
                            </div>
                        </div>

                        <button
                            type="button"
                            className="profile-logout-btn"
                            onClick={handleLogout}
                        >
                            <FiLogOut aria-hidden="true" />
                            <span>Logout</span>
                        </button>
                    </section>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Profile;
