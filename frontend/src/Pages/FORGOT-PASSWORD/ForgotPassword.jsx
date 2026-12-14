import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import '../LOGIN/Login.css';
import { submitForgotPasswordForm } from '../../utils/authFeedback';

const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [feedback, setFeedback] = useState(null); // { kind: 'success' | 'error', message: string }
    const submittingRef = useRef(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (loading || submittingRef.current) return;

        submittingRef.current = true;
        setLoading(true);
        setFeedback(null);

        try {
            const result = await submitForgotPasswordForm({ email });
            setFeedback({
                kind: result.kind,
                message: result.message
            });

            if (result.ok) {
                setEmail('');
            }
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    return (
        <div className="login-page">
            <form className="login-form" onSubmit={handleSubmit} noValidate>
                <span className="auth-kicker">H&amp;B FASHION</span>
                <h1>Forgot Password</h1>
                <p>
                    Enter your registered email address and we will send you instructions to reset
                    your password.
                </p>

                <label htmlFor="forgot-email" className="sr-only">
                    Email Address
                </label>
                <input
                    id="forgot-email"
                    type="email"
                    name="email"
                    placeholder="Enter Email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => {
                        setEmail(event.target.value);
                        if (feedback?.kind === 'error') {
                            setFeedback(null);
                        }
                    }}
                    disabled={loading}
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

                <button type="submit" disabled={loading}>
                    {loading ? 'Sending Reset Link...' : 'Send Reset Link'}
                </button>

                <p className="auth-secondary-links">
                    Remembered your password?
                    <Link to="/login"> Back to Sign In</Link>
                </p>
            </form>
        </div>
    );
};

export default ForgotPassword;
