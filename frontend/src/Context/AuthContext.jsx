import { useCallback, useState } from 'react';
import { AuthContext } from './useAuth';

const buildSafeUser = (userData) => {
    if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
        return null;
    }

    return {
        id: userData.id ?? userData._id ?? '',
        name: typeof userData.name === 'string' ? userData.name : '',
        email: typeof userData.email === 'string' ? userData.email : '',
        phone: typeof userData.phone === 'string' ? userData.phone : ''
    };
};

const clearStoredSession = () => {
    try {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('user');
    } catch {
        // Ignore storage errors in restricted environments
    }
};

const readStoredAuth = () => {
    try {
        const storedToken = sessionStorage.getItem('token');
        const storedUserRaw = sessionStorage.getItem('user');

        if (!storedToken || !storedToken.trim() || !storedUserRaw) {
            return { token: null, user: null };
        }

        const parsedUser = JSON.parse(storedUserRaw);
        const safeUser = buildSafeUser(parsedUser);

        if (!safeUser || (!safeUser.id && !safeUser.email)) {
            clearStoredSession();
            return { token: null, user: null };
        }

        return {
            token: storedToken.trim(),
            user: safeUser
        };
    } catch {
        clearStoredSession();
        return { token: null, user: null };
    }
};

const AuthProvider = ({ children }) => {
    const [auth, setAuth] = useState(() => readStoredAuth());
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const login = useCallback((token, userData) => {
        const safeUser = buildSafeUser(userData);
        if (!token || typeof token !== 'string' || !token.trim() || !safeUser) {
            throw new Error('Invalid authentication data');
        }

        const cleanToken = token.trim();
        sessionStorage.setItem('token', cleanToken);
        sessionStorage.setItem('user', JSON.stringify(safeUser));

        setIsLoggingOut(false);
        setAuth({
            token: cleanToken,
            user: safeUser
        });
    }, []);

    const logout = useCallback(() => {
        clearStoredSession();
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
