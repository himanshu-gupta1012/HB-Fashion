import { useCallback, useState } from 'react';
import { AuthContext } from './useAuth';
import { buildSafeAuthUser } from '../utils/authApi';
import {
    clearStoredAuthSnapshot,
    readStoredAuthSnapshot,
    updateStoredUserSnapshot,
    writeStoredAuthSnapshot
} from '../utils/profileHelpers';

const AuthProvider = ({ children }) => {
    const [auth, setAuth] = useState(() => readStoredAuthSnapshot());
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const login = useCallback((token, userData) => {
        const nextAuth = writeStoredAuthSnapshot(token, userData);
        setIsLoggingOut(false);
        setAuth(nextAuth);
    }, []);

    const updateUser = useCallback((userData) => {
        const safeUser = buildSafeAuthUser(userData);
        if (!safeUser || (!safeUser.id && !safeUser.email)) {
            throw new Error('Invalid user profile data');
        }

        setAuth((prev) => updateStoredUserSnapshot(prev, safeUser));
        return safeUser;
    }, []);

    const logout = useCallback(() => {
        clearStoredAuthSnapshot();
        setIsLoggingOut(true);
        setAuth({
            token: null,
            user: null
        });
    }, []);

    const clearLoggingOut = useCallback(() => {
        setIsLoggingOut(false);
    }, []);

    const value = {
        user: auth.user,
        token: auth.token,
        isAuthenticated: Boolean(auth.token && auth.user),
        isLoggingOut,
        login,
        updateUser,
        logout,
        clearLoggingOut
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthProvider;
