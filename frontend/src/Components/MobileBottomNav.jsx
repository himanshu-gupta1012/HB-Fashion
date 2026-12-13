import { NavLink, useLocation } from 'react-router-dom';
import {
    FiGrid,
    FiHeart,
    FiHome,
    FiShoppingBag,
    FiUser
} from 'react-icons/fi';
import { useAuth } from '../Context/useAuth';
import { useCart } from '../Context/useCart';
import { useWishlist } from '../Context/useWishlist';
import { getMobileNavItems } from '../utils/mobileNavHelpers';
import './MobileBottomNav.css';

const NAV_ICONS = {
    home: FiHome,
    shop: FiGrid,
    wishlist: FiHeart,
    cart: FiShoppingBag,
    account: FiUser
};

const MobileBottomNav = () => {
    const location = useLocation();
    const { isAuthenticated, user } = useAuth();
    const { cartCount } = useCart();
    const { wishlistCount } = useWishlist();

    const items = getMobileNavItems({
        isAuthenticated,
        user,
        pathname: location.pathname,
        cartCount,
        wishlistCount
    });

    return (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
            <ul className="mobile-bottom-nav-list">
                {items.map((item) => {
                    const Icon = NAV_ICONS[item.key];
                    const hasBadge = typeof item.badgeCount === 'number';

                    return (
                        <li key={item.key} className="mobile-bottom-nav-item">
                            <NavLink
                                to={item.to}
                                end={item.end}
                                state={item.state}
                                aria-label={item.ariaLabel}
                                title={item.ariaLabel}
                                className={({ isActive }) => {
                                    const active = isActive || Boolean(item.isActiveOverride);
                                    return `mobile-bottom-nav-link${active ? ' is-active' : ''}`;
                                }}
                            >
                                <span className="mobile-bottom-nav-icon-wrap">
                                    <Icon aria-hidden="true" />
                                    {hasBadge && (
                                        <span
                                            className={`mobile-bottom-nav-badge${
                                                item.badgeCount === 0 ? ' is-zero' : ''
                                            }`}
                                            aria-hidden="true"
                                        >
                                            {item.badgeText}
                                        </span>
                                    )}
                                    {item.key === 'account' && item.isAuthenticated && (
                                        <span
                                            className="mobile-bottom-nav-auth-dot"
                                            aria-hidden="true"
                                        />
                                    )}
                                </span>
                                <span className="mobile-bottom-nav-label">
                                    {item.label}
                                </span>
                            </NavLink>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
};

export default MobileBottomNav;
