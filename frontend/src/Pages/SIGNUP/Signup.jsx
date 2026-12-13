import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import '../SIGNUP/Signup.css';
import { authenticateWithGoogle, postAuth } from '../../utils/authApi';
import { resolvePostLoginRedirect } from '../../utils/authRedirect';
import { useAuth } from '../../Context/useAuth';

const Signup = () => {

    const navigate = useNavigate();
    const location = useLocation();
    const { login } = useAuth();

    const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
    const redirectTo = resolvePostLoginRedirect(location.state);
    const submittingRef = useRef(false);

    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        password: '',
        confirmPassword: ''
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
        if (error) setError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading || submittingRef.current) return;

        const trimmedName = formData.name.trim();
        const trimmedEmail = formData.email.trim();
        const trimmedPhone = formData.phone.trim();

        if (!trimmedName || !trimmedEmail || !formData.password) {
            setError('Name, email, and password are required.');
            return;
        }

        if (formData.password !== formData.confirmPassword) {
            setError('Passwords do not match!');
            return;
        }

        setError('');
        submittingRef.current = true;
        setLoading(true);

        try {
            const data = await postAuth('signup', {
                name: trimmedName,
                email: trimmedEmail,
                phone: trimmedPhone,
                password: formData.password
            });

            alert(data.message || 'Signup Successful!');
            navigate('/login');
        } catch (err) {
            setError(err.message || 'Signup failed. Please try again.');
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        if (loading || submittingRef.current) return;

        setError('');
        submittingRef.current = true;
        setLoading(true);

        try {
            const { token, user } = await authenticateWithGoogle(credentialResponse?.credential);
            login(token, user);
            navigate(redirectTo, { replace: true, state: null });
        } catch (err) {
            setError(err.message || 'Google sign-up failed. Please try again.');
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const handleGoogleError = () => {
        setError('Google sign-in was cancelled or failed. Please try again.');
    };

    return (
        <div className="signup-page">

            <form className="signup-form" onSubmit={handleSubmit}>

                <span className="auth-kicker">H&amp;B FASHION</span>
                <h1>Create Account</h1>

                <p>Join H&B Fashion Today</p>

                <input
                    type="text"
                    name="name"
                    placeholder="Full Name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                />

                <input
                    type="email"
                    name="email"
                    placeholder="Email Address"
                    value={formData.email}
                    onChange={handleChange}
                    required
                />

                <input
                    type="tel"
                    name="phone"
                    placeholder="Phone Number"
                    value={formData.phone}
                    onChange={handleChange}
                    required
                />

                <input
                    type="password"
                    name="password"
                    placeholder="Create Password"
                    value={formData.password}
                    onChange={handleChange}
                    required
                />

                <input
                    type="password"
                    name="confirmPassword"
                    placeholder="Confirm Password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    required
                />

                {error && (
                    <p role="alert" style={{ color: '#b91c1c', fontWeight: 500 }}>
                        {error}
                    </p>
                )}

                <button type="submit" disabled={loading}>
                    {loading ? 'Creating Account...' : 'Create Account'}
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
                    Already have an account?
                    <Link to="/login"> Sign In</Link>
                </p>

            </form>

        </div>
    );
};

export default Signup;
