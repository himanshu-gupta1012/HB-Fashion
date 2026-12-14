import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import '../SIGNUP/Signup.css';
import { authenticateWithGoogle } from '../../utils/authApi';
import { formatAuthErrorMessage, submitSignupForm } from '../../utils/authFeedback';
import { resolvePostLoginRedirect } from '../../utils/authRedirect';
import { useAuth } from '../../Context/useAuth';

const INITIAL_SIGNUP_FORM = {
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: ''
};

const REDIRECT_DELAY_MS = 1200;

const Signup = () => {

    const navigate = useNavigate();
    const location = useLocation();
    const { login } = useAuth();

    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
    const redirectTo = resolvePostLoginRedirect(location.state);
    const submittingRef = useRef(false);
    const redirectTimerRef = useRef(null);

    const [formData, setFormData] = useState(INITIAL_SIGNUP_FORM);
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState(null); // { kind: 'success' | 'error', message: string }

    useEffect(() => {
        return () => {
            if (redirectTimerRef.current) {
                clearTimeout(redirectTimerRef.current);
            }
        };
    }, []);

    const isSuccessPending = feedback?.kind === 'success';
    const isFormBusy = loading || isSuccessPending;

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
        if (feedback?.kind === 'error') {
            setFeedback(null);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isFormBusy || submittingRef.current) return;

        setFeedback(null);
        submittingRef.current = true;
        setLoading(true);

        try {
            const result = await submitSignupForm({ formData });

            if (!result.ok) {
                setFeedback({ kind: 'error', message: result.message });
                return;
            }

            setFormData(INITIAL_SIGNUP_FORM);
            setFeedback({ kind: 'success', message: result.message });

            redirectTimerRef.current = setTimeout(() => {
                navigate('/login', {
                    replace: true,
                    state: { notice: result.loginNotice }
                });
            }, REDIRECT_DELAY_MS);
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        if (isFormBusy || submittingRef.current) return;

        setFeedback(null);
        submittingRef.current = true;
        setLoading(true);

        try {
            const { token, user } = await authenticateWithGoogle(credentialResponse?.credential);
            login(token, user);
            navigate(redirectTo, { replace: true, state: null });
        } catch (err) {
            setFeedback({
                kind: 'error',
                message: formatAuthErrorMessage(err, 'Google sign-up failed. Please try again.')
            });
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const handleGoogleError = () => {
        setFeedback({
            kind: 'error',
            message: 'Google sign-in was cancelled or failed. Please try again.'
        });
    };

    return (
        <div className="signup-page">

            <form className="signup-form" onSubmit={handleSubmit}>

                <span className="auth-kicker">H&amp;B FASHION</span>
                <h1>Create Account</h1>

                <p>Join H&B Fashion Today</p>

                <label htmlFor="signup-name" className="sr-only">
                    Full Name
                </label>
                <input
                    id="signup-name"
                    type="text"
                    name="name"
                    placeholder="Full Name"
                    autoComplete="name"
                    value={formData.name}
                    onChange={handleChange}
                    disabled={isFormBusy}
                    required
                />

                <label htmlFor="signup-email" className="sr-only">
                    Email Address
                </label>
                <input
                    id="signup-email"
                    type="email"
                    name="email"
                    placeholder="Email Address"
                    autoComplete="email"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={isFormBusy}
                    required
                />

                <label htmlFor="signup-phone" className="sr-only">
                    Phone Number
                </label>
                <input
                    id="signup-phone"
                    type="tel"
                    name="phone"
                    placeholder="Phone Number"
                    autoComplete="tel"
                    value={formData.phone}
                    onChange={handleChange}
                    disabled={isFormBusy}
                    required
                />

                <label htmlFor="signup-password" className="sr-only">
                    Create Password
                </label>
                <input
                    id="signup-password"
                    type="password"
                    name="password"
                    placeholder="Create Password"
                    autoComplete="new-password"
                    value={formData.password}
                    onChange={handleChange}
                    disabled={isFormBusy}
                    required
                />

                <label htmlFor="signup-confirm-password" className="sr-only">
                    Confirm Password
                </label>
                <input
                    id="signup-confirm-password"
                    type="password"
                    name="confirmPassword"
                    placeholder="Confirm Password"
                    autoComplete="new-password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    disabled={isFormBusy}
                    required
                />

                {feedback && (
                    <div
                        className={`auth-feedback is-${feedback.kind}`}
                        role={feedback.kind === 'error' ? 'alert' : 'status'}
                        aria-live={feedback.kind === 'error' ? 'assertive' : 'polite'}
                    >
                        {feedback.message}
                    </div>
                )}

                <button type="submit" disabled={isFormBusy}>
                    {loading
                        ? 'Creating Account...'
                        : isSuccessPending
                          ? 'Redirecting...'
                          : 'Create Account'}
                </button>

                {googleClientId && (
                    <div className={`google-login-section${isFormBusy ? ' is-loading' : ''}`}>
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
                    Already have an account?
                    <Link to="/login"> Sign In</Link>
                </p>

            </form>

        </div>
    );
};

export default Signup;
