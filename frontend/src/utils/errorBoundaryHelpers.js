export const INITIAL_ERROR_BOUNDARY_STATE = Object.freeze({
    hasError: false
});

export const ERROR_BOUNDARY_COPY = Object.freeze({
    kicker: 'H&B FASHION',
    title: 'Something Went Wrong',
    message:
        'We encountered an unexpected display error. Please try again or return to the home page.',
    retryLabel: 'Try Again',
    homeLabel: 'Go to Home'
});

/**
 * Pure state transition for React's `getDerivedStateFromError`.
 * Never stores raw stack traces or sensitive error payloads in UI state.
 */
export const getErrorBoundaryDerivedState = () => ({
    hasError: true
});

/**
 * Pure state reset for recovering from the fallback UI.
 */
export const resetErrorBoundaryState = () => ({
    hasError: false
});

/**
 * Logs error details strictly in development environments without exposing
 * internal stack traces or component trees to production users.
 */
export const logErrorBoundaryFailure = ({
    error,
    errorInfo,
    isDev = Boolean(import.meta.env?.DEV),
    logger = console
} = {}) => {
    if (!isDev || typeof logger?.error !== 'function') {
        return false;
    }

    logger.error(
        '[ErrorBoundary] Uncaught rendering error:',
        error,
        errorInfo?.componentStack || ''
    );
    return true;
};

/**
 * Coordinates boundary state reset followed by safe navigation to the home page.
 */
export const goHomeFromErrorBoundary = ({
    onReset,
    onGoHome,
    fallbackNavigate
} = {}) => {
    if (typeof onReset === 'function') {
        onReset();
    }

    if (typeof onGoHome === 'function') {
        onGoHome();
        return 'custom';
    }

    if (typeof fallbackNavigate === 'function') {
        fallbackNavigate('/');
        return 'fallback';
    }

    return 'reset_only';
};
