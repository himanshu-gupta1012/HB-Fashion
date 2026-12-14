import { Component } from 'react';
import { FiAlertTriangle, FiHome, FiRefreshCw } from 'react-icons/fi';
import {
    ERROR_BOUNDARY_COPY,
    INITIAL_ERROR_BOUNDARY_STATE,
    getErrorBoundaryDerivedState,
    goHomeFromErrorBoundary,
    logErrorBoundaryFailure,
    resetErrorBoundaryState
} from '../utils/errorBoundaryHelpers';
import './ErrorBoundary.css';

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { ...INITIAL_ERROR_BOUNDARY_STATE };
    }

    static getDerivedStateFromError() {
        return getErrorBoundaryDerivedState();
    }

    componentDidCatch(error, errorInfo) {
        logErrorBoundaryFailure({
            error,
            errorInfo,
            isDev: Boolean(import.meta.env?.DEV)
        });
    }

    componentDidUpdate(prevProps) {
        if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
            this.setState(resetErrorBoundaryState());
        }
    }

    handleReset = () => {
        this.setState(resetErrorBoundaryState());
        if (typeof this.props.onReset === 'function') {
            this.props.onReset();
        }
    };

    handleGoHome = () => {
        goHomeFromErrorBoundary({
            onReset: this.handleReset,
            onGoHome: this.props.onGoHome,
            fallbackNavigate: (targetPath) => {
                if (typeof window !== 'undefined' && window.location) {
                    window.location.assign(targetPath);
                }
            }
        });
    };

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        const kicker = this.props.kicker || ERROR_BOUNDARY_COPY.kicker;
        const title = this.props.title || ERROR_BOUNDARY_COPY.title;
        const message = this.props.message || ERROR_BOUNDARY_COPY.message;

        return (
            <section className="error-boundary-page" aria-labelledby="error-boundary-heading">
                <div className="error-boundary-card" role="alert" aria-live="assertive">
                    <span className="error-boundary-kicker">{kicker}</span>

                    <div className="error-boundary-icon" aria-hidden="true">
                        <FiAlertTriangle />
                    </div>

                    <h1 id="error-boundary-heading">{title}</h1>

                    <p className="error-boundary-message">{message}</p>

                    <div className="error-boundary-actions">
                        <button
                            type="button"
                            className="error-boundary-retry-btn"
                            onClick={this.handleReset}
                        >
                            <FiRefreshCw aria-hidden="true" />
                            <span>{ERROR_BOUNDARY_COPY.retryLabel}</span>
                        </button>

                        <button
                            type="button"
                            className="error-boundary-home-btn"
                            onClick={this.handleGoHome}
                        >
                            <FiHome aria-hidden="true" />
                            <span>{ERROR_BOUNDARY_COPY.homeLabel}</span>
                        </button>
                    </div>
                </div>
            </section>
        );
    }
}

export default ErrorBoundary;
