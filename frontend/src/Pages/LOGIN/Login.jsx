import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import '../LOGIN/Login.css';
import { authenticateWithGoogle, buildSafeAuthUser, postAuth } from '../../utils/authApi';
import { resolvePostLoginRedirect } from '../../utils/authRedirect';
import { useAuth } from '../../Context/useAuth';

const Login = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { login } = useAuth();

    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState(() =>
        typeof location.state?.notice === 'string' ? location.state.notice : ''
    );

    const redirectTo = resolvePostLoginRedirect(location.state);

    const completeLogin = (data) => {
        const safeUser = buildSafeAuthUser(data?.user);
        if (!data?.token || !safeUser) {
            throw new Error('Invalid login response from server.');
        }

        login(data.token, safeUser);
        navigate(redirectTo, { replace: true, state: null });
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        if (loading) return;

        const trimmedEmail = email.trim();
        if (!trimmedEmail || !password) {
            setError('Email and password are required.');
            return;
        }

        setError('');
        setLoading(true);

        try {
            const data = await postAuth('login', {
                email: trimmedEmail,
                password
            });

            completeLogin(data);
        } catch (err) {
            setError(err.message || 'Login failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        if (loading) return;

        setError('');
        setLoading(true);

        try {
            const { token, user } = await authenticateWithGoogle(credentialResponse?.credential);
            login(token, user);
            navigate(redirectTo, { replace: true, state: null });
        } catch (err) {
            setError(err.message || 'Google login failed. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleError = () => {
        setError('Google sign-in was cancelled or failed. Please try again.');
    };

    return (
        <div className="login-page">

            <form className="login-form" onSubmit={handleLogin}>

                <span className="auth-kicker">H&amp;B FASHION</span>
                <h1>Welcome Back</h1>
                <p>Login to your H&B Fashion account</p>

                {notice && (
                    <div
                        className="auth-feedback is-success"
                        role="status"
                        aria-live="polite"
                    >
                        {notice}
                    </div>
                )}

                <label htmlFor="login-email" className="sr-only">
                    Email Address
                </label>
                <input
                    id="login-email"
                    type="email"
                    placeholder="Enter Email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError('');
                        if (notice) setNotice('');
                    }}
                    required
                />

                <label htmlFor="login-password" className="sr-only">
                    Password
                </label>
                <input
                    id="login-password"
                    type="password"
                    placeholder="Enter Password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError('');
                    }}
                    required
                />

                <div className="login-forgot-row">
                    <Link to="/forgot-password" className="login-forgot-link">
                        Forgot Password?
                    </Link>
                </div>

                {error && (
                    <div className="auth-feedback is-error" role="alert" aria-live="assertive">
                        {error}
                    </div>
                )}

                <button type="submit" disabled={loading}>
                    {loading ? 'Logging in...' : 'Login'}
                </button>

                {googleClientId && (
                    <div className={`google-login-section${loading ? ' is-loading' : ''}`}>
                        <div className="auth-divider">
                            <span>OR</span>
                        </div>
                        <div className="google-btn-wrapper">
                            <GoogleLogin
                                onSuccess={handleGoogleSuccess}
                                onError={handleGoogleError}
                                theme="outline"
                                size="large"
                                shape="rectangular"
                                text="continue_with"
                            />
                        </div>
                    </div>
                )}

                <p>
                    Don't have an account?
                    <Link to="/signup"> Sign Up</Link>
                </p>

            </form>

        </div>
    );
};

export default Login;
