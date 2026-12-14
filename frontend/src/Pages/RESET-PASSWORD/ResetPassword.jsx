import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import '../LOGIN/Login.css';
import { submitResetPasswordForm } from '../../utils/authFeedback';

const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const location = useLocation();

    const resetToken = (searchParams.get('token') || '').trim();

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPasswords, setShowPasswords] = useState({
        newPassword: false,
        confirmPassword: false
    });
    const [loading, setLoading] = useState(false);
    const [resetCompleted, setResetCompleted] = useState(() =>
        Boolean(location.state?.resetComplete)
    );
    const [feedback, setFeedback] = useState(null); // { kind: 'success' | 'error', message: string }

    const submittingRef = useRef(false);

    const toggleVisibility = (field) => {
        setShowPasswords((prev) => ({
            ...prev,
            [field]: !prev[field]
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (loading || submittingRef.current) return;

        submittingRef.current = true;
        setLoading(true);
        setFeedback(null);

        try {
            const result = await submitResetPasswordForm({
                token: resetToken,
                newPassword,
                confirmPassword
            });

            if (!result.ok) {
                setFeedback({
                    kind: 'error',
                    message: result.message
                });
                return;
            }

            setNewPassword('');
            setConfirmPassword('');
            setShowPasswords({ newPassword: false, confirmPassword: false });
            setResetCompleted(true);
            setFeedback({
                kind: 'success',
                message: result.message
            });
            navigate('/reset-password', { replace: true, state: { resetComplete: true } });
        } finally {
            submittingRef.current = false;
            setLoading(false);
        }
    };

    const isTokenMissing = !resetToken && !resetCompleted;

    return (
        <div className="login-page">
            <form className="login-form" onSubmit={handleSubmit} noValidate>
                <span className="auth-kicker">H&amp;B FASHION</span>
                <h1>Reset Password</h1>
                <p>Choose a strong new password for your H&amp;B Fashion account.</p>

                {isTokenMissing ? (
                    <>
                        <div className="auth-feedback is-error" role="alert" aria-live="assertive">
                            This password reset link is missing or invalid. Please request a new
                            reset link.
                        </div>
                        <p className="auth-secondary-links">
                            <Link to="/forgot-password">Request New Reset Link</Link>
                            {' · '}
                            <Link to="/login">Back to Sign In</Link>
                        </p>
                    </>
                ) : resetCompleted ? (
                    <>
                        <div className="auth-feedback is-success" role="status" aria-live="polite">
                            {feedback?.message ||
                                'Your password has been reset successfully. Please sign in with your new password.'}
                        </div>
                        <Link to="/login" className="auth-cta-link">
                            Sign In Now
                        </Link>
                    </>
                ) : (
                    <>
                        <label htmlFor="reset-new-password" className="sr-only">
                            New Password
                        </label>
                        <div className="auth-password-wrap">
                            <input
                                id="reset-new-password"
                                type={showPasswords.newPassword ? 'text' : 'password'}
                                name="newPassword"
                                placeholder="New Password (min 6 characters)"
                                autoComplete="new-password"
                                value={newPassword}
                                onChange={(event) => {
                                    setNewPassword(event.target.value);
                                    if (feedback?.kind === 'error') {
                                        setFeedback(null);
                                    }
                                }}
                                disabled={loading}
                                required
                            />
                            <button
                                type="button"
                                className="auth-password-toggle"
                                onClick={() => toggleVisibility('newPassword')}
                                disabled={loading}
                                aria-label={
                                    showPasswords.newPassword
                                        ? 'Hide new password'
                                        : 'Show new password'
                                }
                                aria-pressed={showPasswords.newPassword}
                            >
                                {showPasswords.newPassword ? (
                                    <FiEyeOff aria-hidden="true" />
                                ) : (
                                    <FiEye aria-hidden="true" />
                                )}
                            </button>
                        </div>

                        <label htmlFor="reset-confirm-password" className="sr-only">
                            Confirm New Password
                        </label>
                        <div className="auth-password-wrap">
                            <input
                                id="reset-confirm-password"
                                type={showPasswords.confirmPassword ? 'text' : 'password'}
                                name="confirmPassword"
                                placeholder="Confirm New Password"
                                autoComplete="new-password"
                                value={confirmPassword}
                                onChange={(event) => {
                                    setConfirmPassword(event.target.value);
                                    if (feedback?.kind === 'error') {
                                        setFeedback(null);
                                    }
                                }}
                                disabled={loading}
                                required
                            />
                            <button
                                type="button"
                                className="auth-password-toggle"
                                onClick={() => toggleVisibility('confirmPassword')}
                                disabled={loading}
                                aria-label={
                                    showPasswords.confirmPassword
                                        ? 'Hide confirm new password'
                                        : 'Show confirm new password'
                                }
                                aria-pressed={showPasswords.confirmPassword}
                            >
                                {showPasswords.confirmPassword ? (
                                    <FiEyeOff aria-hidden="true" />
                                ) : (
                                    <FiEye aria-hidden="true" />
                                )}
                            </button>
                        </div>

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
                            {loading ? 'Resetting Password...' : 'Reset Password'}
                        </button>

                        <p className="auth-secondary-links">
                            Need another link?
                            <Link to="/forgot-password"> Request Again</Link>
                        </p>
                    </>
                )}
            </form>
        </div>
    );
};

export default ResetPassword;
