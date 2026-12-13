import { FiAlertCircle, FiRefreshCw, FiShoppingBag } from 'react-icons/fi';
import './CatalogStatus.css';

const CatalogStatus = ({
    variant = 'loading',
    title,
    message,
    onRetry,
    actionLabel,
    onAction,
    children
}) => {
    if (variant === 'loading') {
        return (
            <div className="catalog-status-card" role="status" aria-live="polite">
                <div className="catalog-status-spinner" aria-hidden="true" />
                <h3>{title || 'Loading Products...'}</h3>
                <p>{message || 'Fetching the latest styles from H&B Fashion.'}</p>
            </div>
        );
    }

    if (variant === 'error') {
        return (
            <div className="catalog-status-card is-error" role="alert">
                <div className="catalog-status-icon is-error">
                    <FiAlertCircle aria-hidden="true" />
                </div>
                <h3>{title || 'Unable to Load Products'}</h3>
                <p>{message || 'Something went wrong while fetching products.'}</p>
                <div className="catalog-status-actions">
                    {typeof onRetry === 'function' && (
                        <button
                            type="button"
                            className="catalog-status-btn"
                            onClick={onRetry}
                        >
                            <FiRefreshCw aria-hidden="true" />
                            <span>Try Again</span>
                        </button>
                    )}
                    {actionLabel && typeof onAction === 'function' && (
                        <button
                            type="button"
                            className="catalog-status-btn is-secondary"
                            onClick={onAction}
                        >
                            {actionLabel}
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="catalog-status-card">
            <div className="catalog-status-icon">
                <FiShoppingBag aria-hidden="true" />
            </div>
            <h3>{title || 'No Products Found'}</h3>
            <p>{message || 'No products match your current filter selection.'}</p>
            {actionLabel && typeof onAction === 'function' && (
                <div className="catalog-status-actions">
                    <button
                        type="button"
                        className="catalog-status-btn"
                        onClick={onAction}
                    >
                        {actionLabel}
                    </button>
                </div>
            )}
            {children}
        </div>
    );
};

export default CatalogStatus;
