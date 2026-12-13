import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../Context/useAuth';
import { buildProtectedRedirectState } from '../utils/authRedirect';

const ProtectedRoute = ({ children }) => {
    const { isAuthenticated, isLoggingOut } = useAuth();
    const location = useLocation();

    if (!isAuthenticated) {
        if (isLoggingOut) {
            return <Navigate to="/" replace state={null} />;
        }

        return (
            <Navigate
                to="/login"
                replace
                state={buildProtectedRedirectState(location)}
            />
        );
    }

    return children;
};

export default ProtectedRoute;
