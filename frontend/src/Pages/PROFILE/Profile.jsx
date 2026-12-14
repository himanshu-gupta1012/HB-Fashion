import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    FiAlertCircle,
    FiArrowLeft,
    FiBriefcase,
    FiCheck,
    FiCheckCircle,
    FiChevronRight,
    FiEdit2,
    FiEye,
    FiEyeOff,
    FiHeart,
    FiHome,
    FiLock,
    FiLogOut,
    FiMail,
    FiMapPin,
    FiPackage,
    FiPhone,
    FiPlus,
    FiRefreshCw,
    FiTrash2,
    FiUser
} from 'react-icons/fi';
import { useAuth } from '../../Context/useAuth';
import { useWishlist } from '../../Context/useWishlist';
import CustomSelect from '../../Components/CustomSelect';
import { INDIAN_STATES, getCitiesByState } from '../../data/indianLocations';
import { fetchCurrentUser } from '../../utils/authApi';
import {
    createSavedAddress,
    deleteSavedAddress,
    fetchSavedAddresses,
    setDefaultSavedAddress,
    updateSavedAddress
} from '../../utils/addressApi';
import {
    ADDRESS_TYPES,
    MAX_SAVED_ADDRESSES,
    createEmptyAddressForm,
    mapAddressToFormData,
    validateAddressForm
} from '../../utils/addressHelpers';
import {
    getUserInitials,
    submitChangePassword,
    submitProfileUpdate
} from '../../utils/profileHelpers';
import './Profile.css';

const INITIAL_PASSWORD_FORM = {
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
};

const INITIAL_PASSWORD_VISIBILITY = {
    currentPassword: false,
    newPassword: false,
    confirmPassword: false
};

const Profile = () => {
    const { user, token, updateUser, logout, clearLoggingOut } = useAuth();
    const { wishlistCount } = useWishlist();
    const navigate = useNavigate();

    const [profileUser, setProfileUser] = useState(() => user);
    const [loadingProfile, setLoadingProfile] = useState(Boolean(token));
    const [fetchError, setFetchError] = useState('');
    const [isEditing, setIsEditing] = useState(false);
    const [formData, setFormData] = useState({
        name: user?.name || '',
        phone: user?.phone || ''
    });
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState(null); // { kind: 'success' | 'error', message: string }
    const [passwordForm, setPasswordForm] = useState(INITIAL_PASSWORD_FORM);
    const [showPasswords, setShowPasswords] = useState(INITIAL_PASSWORD_VISIBILITY);
    const [changingPassword, setChangingPassword] = useState(false);
    const [passwordFeedback, setPasswordFeedback] = useState(null); // { kind: 'success' | 'error', message: string }

    const [addresses, setAddresses] = useState([]);
    const [loadingAddresses, setLoadingAddresses] = useState(Boolean(token));
    const [addressesError, setAddressesError] = useState('');
    const [addressFeedback, setAddressFeedback] = useState(null); // { kind: 'success' | 'error', message: string }
    const [addressFormMode, setAddressFormMode] = useState(null); // null | 'create' | 'edit'
    const [editingAddressId, setEditingAddressId] = useState(null);
    const [addressForm, setAddressForm] = useState(() => createEmptyAddressForm(user));
    const [savingAddress, setSavingAddress] = useState(false);
    const [confirmingDeleteId, setConfirmingDeleteId] = useState(null);
    const [addressActionId, setAddressActionId] = useState(null);

    const submittingRef = useRef(false);
    const submittingPasswordRef = useRef(false);
    const submittingAddressRef = useRef(false);
    const isEditingRef = useRef(isEditing);

    useEffect(() => {
        isEditingRef.current = isEditing;
    }, [isEditing]);

    const applyLoadedUser = useCallback(
        (loadedUser) => {
            setProfileUser(loadedUser);
            updateUser(loadedUser);
            if (!isEditingRef.current) {
                setFormData({
                    name: loadedUser?.name || '',
                    phone: loadedUser?.phone || ''
                });
            }
        },
        [updateUser]
    );

    const handleProfileResponse = useCallback(
        (data) => {
            if (data?.user) {
                applyLoadedUser(data.user);
                setFetchError('');
            }
        },
        [applyLoadedUser]
    );

    const handleProfileLoadError = useCallback(
        (err) => {
            if (err?.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setFetchError(err?.message || 'Unable to load your profile right now.');
        },
        [logout, clearLoggingOut]
    );

    const handleRetryProfile = async () => {
        if (!token || loadingProfile) return;
        setLoadingProfile(true);
        setFetchError('');

        try {
            const data = await fetchCurrentUser({ token });
            handleProfileResponse(data);
        } catch (err) {
            handleProfileLoadError(err);
        } finally {
            setLoadingProfile(false);
        }
    };

    useEffect(() => {
        if (!token) {
            return undefined;
        }

        const controller = new AbortController();

        const run = async () => {
            try {
                const data = await fetchCurrentUser({ token, signal: controller.signal });
                if (!controller.signal.aborted) {
                    handleProfileResponse(data);
                }
            } catch (err) {
                if (err?.name === 'AbortError' || controller.signal.aborted) {
                    return;
                }
                handleProfileLoadError(err);
            } finally {
                if (!controller.signal.aborted) {
                    setLoadingProfile(false);
                }
            }
        };

        run();

        return () => {
            controller.abort();
        };
    }, [token, handleProfileResponse, handleProfileLoadError]);

    useEffect(() => {
        if (!token) {
            return undefined;
        }

        const controller = new AbortController();

        const run = async () => {
            try {
                const data = await fetchSavedAddresses(token, { signal: controller.signal });
                if (!controller.signal.aborted) {
                    setAddresses(Array.isArray(data?.addresses) ? data.addresses : []);
                    setAddressesError('');
                }
            } catch (err) {
                if (err?.name === 'AbortError' || controller.signal.aborted) {
                    return;
                }
                if (err?.status === 401) {
                    logout();
                    clearLoggingOut();
                    return;
                }
                setAddressesError(err?.message || 'Unable to load your saved addresses.');
            } finally {
                if (!controller.signal.aborted) {
                    setLoadingAddresses(false);
                }
            }
        };

        run();

        return () => {
            controller.abort();
        };
    }, [token, logout, clearLoggingOut]);

    const activeUser = profileUser || user;
    const displayName = activeUser?.name?.trim() || 'H&B Customer';
    const displayEmail = activeUser?.email?.trim() || 'Not provided';
    const displayPhone = activeUser?.phone?.trim() || '';
    const authProviderLabel =
        activeUser?.authProvider === 'google' ? 'Google Member' : 'Signed In Member';
    const initials = getUserInitials(activeUser?.name, activeUser?.email);

    const handleStartEdit = () => {
        if (saving) return;
        setFeedback(null);
        setFormData({
            name: activeUser?.name || '',
            phone: activeUser?.phone || ''
        });
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        if (saving) return;
        setFormData({
            name: activeUser?.name || '',
            phone: activeUser?.phone || ''
        });
        setFeedback(null);
        setIsEditing(false);
    };

    const handleFieldChange = (event) => {
        const { name, value } = event.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value
        }));
        if (feedback?.kind === 'error') {
            setFeedback(null);
        }
    };

    const handleSaveChanges = async (event) => {
        event.preventDefault();
        if (saving || submittingRef.current) return;

        submittingRef.current = true;
        setSaving(true);
        setFeedback(null);

        try {
            const result = await submitProfileUpdate({
                formData,
                token,
                updateUser,
                onUnauthorized: () => {
                    logout();
                    clearLoggingOut();
                }
            });

            if (result.unauthorized) {
                return;
            }

            if (!result.ok) {
                setFeedback({
                    kind: 'error',
                    message: result.message
                });
                return;
            }

            setProfileUser(result.user);
            setFormData({
                name: result.user.name || '',
                phone: result.user.phone || ''
            });
            setIsEditing(false);
            setFetchError('');
            setFeedback({
                kind: 'success',
                message: result.message
            });
        } finally {
            submittingRef.current = false;
            setSaving(false);
        }
    };

    const handleLogout = () => {
        logout();
        clearLoggingOut();
        navigate('/login', { replace: true, state: null });
    };

    const handlePasswordFieldChange = (event) => {
        const { name, value } = event.target;
        setPasswordForm((prev) => ({
            ...prev,
            [name]: value
        }));
        if (passwordFeedback) {
            setPasswordFeedback(null);
        }
    };

    const togglePasswordVisibility = (fieldName) => {
        setShowPasswords((prev) => ({
            ...prev,
            [fieldName]: !prev[fieldName]
        }));
    };

    const handleChangePassword = async (event) => {
        event.preventDefault();
        if (changingPassword || submittingPasswordRef.current) return;

        submittingPasswordRef.current = true;
        setChangingPassword(true);
        setPasswordFeedback(null);

        try {
            const result = await submitChangePassword({
                formData: passwordForm,
                token,
                onUnauthorized: () => {
                    logout();
                    clearLoggingOut();
                }
            });

            if (result.unauthorized) {
                return;
            }

            if (!result.ok) {
                setPasswordFeedback({
                    kind: 'error',
                    message: result.message
                });
                return;
            }

            setPasswordForm(INITIAL_PASSWORD_FORM);
            setShowPasswords(INITIAL_PASSWORD_VISIBILITY);
            setPasswordFeedback({
                kind: 'success',
                message: result.message
            });
        } finally {
            submittingPasswordRef.current = false;
            setChangingPassword(false);
        }
    };

    const isGoogleOnlyAccount = activeUser?.authProvider === 'google';
    const availableAddressCities = getCitiesByState(addressForm.state);
    const isAddressLimitReached = addresses.length >= MAX_SAVED_ADDRESSES;

    const handleRetryAddresses = async () => {
        if (!token || loadingAddresses) return;
        setLoadingAddresses(true);
        setAddressesError('');

        try {
            const data = await fetchSavedAddresses(token);
            setAddresses(Array.isArray(data?.addresses) ? data.addresses : []);
        } catch (err) {
            if (err?.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setAddressesError(err?.message || 'Unable to load your saved addresses.');
        } finally {
            setLoadingAddresses(false);
        }
    };

    const handleStartCreateAddress = () => {
        if (savingAddress || isAddressLimitReached) return;
        setAddressFeedback(null);
        setConfirmingDeleteId(null);
        setEditingAddressId(null);
        setAddressForm({
            ...createEmptyAddressForm(activeUser),
            isDefault: addresses.length === 0
        });
        setAddressFormMode('create');
    };

    const handleStartEditAddress = (address) => {
        if (savingAddress || !address?.id) return;
        setAddressFeedback(null);
        setConfirmingDeleteId(null);
        setEditingAddressId(address.id);
        setAddressForm(mapAddressToFormData(address));
        setAddressFormMode('edit');
    };

    const handleCancelAddressForm = () => {
        if (savingAddress) return;
        setAddressFormMode(null);
        setEditingAddressId(null);
        setAddressForm(createEmptyAddressForm(activeUser));
        setAddressFeedback(null);
    };

    const handleAddressFieldChange = (event) => {
        const { name, value, type, checked } = event.target;
        setAddressForm((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
        if (addressFeedback?.kind === 'error') {
            setAddressFeedback(null);
        }
    };

    const handleAddressStateChange = (event) => {
        const nextState = event.target.value;
        setAddressForm((prev) => ({
            ...prev,
            state: nextState,
            city: ''
        }));
        if (addressFeedback?.kind === 'error') {
            setAddressFeedback(null);
        }
    };

    const handleSaveAddress = async (event) => {
        event.preventDefault();
        if (savingAddress || submittingAddressRef.current) return;

        const validation = validateAddressForm(addressForm);
        if (!validation.valid) {
            setAddressFeedback({ kind: 'error', message: validation.message });
            return;
        }

        submittingAddressRef.current = true;
        setSavingAddress(true);
        setAddressFeedback(null);

        try {
            const data =
                addressFormMode === 'edit' && editingAddressId
                    ? await updateSavedAddress(token, editingAddressId, validation.payload)
                    : await createSavedAddress(token, validation.payload);

            if (Array.isArray(data?.addresses)) {
                setAddresses(data.addresses);
            }
            setAddressFormMode(null);
            setEditingAddressId(null);
            setAddressForm(createEmptyAddressForm(activeUser));
            setAddressFeedback({
                kind: 'success',
                message:
                    data?.message ||
                    (addressFormMode === 'edit'
                        ? 'Address updated successfully.'
                        : 'Address saved successfully.')
            });
        } catch (err) {
            if (err?.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setAddressFeedback({
                kind: 'error',
                message: err?.message || 'Unable to save address. Please try again.'
            });
        } finally {
            submittingAddressRef.current = false;
            setSavingAddress(false);
        }
    };

    const handleSetDefaultAddress = async (addressId) => {
        if (!token || !addressId || addressActionId || savingAddress) return;
        setAddressActionId(addressId);
        setAddressFeedback(null);
        setConfirmingDeleteId(null);

        try {
            const data = await setDefaultSavedAddress(token, addressId);
            if (Array.isArray(data?.addresses)) {
                setAddresses(data.addresses);
            }
            setAddressFeedback({
                kind: 'success',
                message: data?.message || 'Default address updated successfully.'
            });
        } catch (err) {
            if (err?.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setAddressFeedback({
                kind: 'error',
                message: err?.message || 'Unable to update default address.'
            });
        } finally {
            setAddressActionId(null);
        }
    };

    const handleConfirmDeleteAddress = async (addressId) => {
        if (!token || !addressId || addressActionId || savingAddress) return;
        setAddressActionId(addressId);
        setAddressFeedback(null);

        try {
            const data = await deleteSavedAddress(token, addressId);
            if (Array.isArray(data?.addresses)) {
                setAddresses(data.addresses);
            }
            if (editingAddressId === addressId) {
                setAddressFormMode(null);
                setEditingAddressId(null);
            }
            setConfirmingDeleteId(null);
            setAddressFeedback({
                kind: 'success',
                message: data?.message || 'Address deleted successfully.'
            });
        } catch (err) {
            if (err?.status === 401) {
                logout();
                clearLoggingOut();
                return;
            }
            setConfirmingDeleteId(null);
            setAddressFeedback({
                kind: 'error',
                message: err?.message || 'Unable to delete address.'
            });
        } finally {
            setAddressActionId(null);
        }
    };

    return (
        <div className="profile-page">
            <div className="profile-container">
                <div className="profile-top-bar">
                    <div>
                        <span className="profile-kicker">H&amp;B FASHION</span>
                        <h1>My Account</h1>
                    </div>

                    <Link to="/" className="profile-continue-link">
                        <FiArrowLeft aria-hidden="true" />
                        <span>Continue Shopping</span>
                    </Link>
                </div>

                <div className="profile-layout">
                    {/* Left Column: Profile Introduction & User Summary */}
                    <aside className="profile-sidebar">
                        <section className="profile-hero-card" aria-label="Account overview">
                            <div className="profile-avatar" aria-hidden="true">
                                {initials}
                            </div>

                            <div className="profile-hero-meta">
                                <span className="profile-member-badge">{authProviderLabel}</span>
                                <h2>{displayName}</h2>
                                <p>{displayEmail}</p>
                            </div>
                        </section>
                    </aside>

                    {/* Right Column: Account Details & Actions */}
                    <div className="profile-main-column">
                        {/* 1. Personal Information */}
                        <section className="profile-card" aria-labelledby="profile-personal-heading">
                            <div className="profile-card-header profile-card-header-split">
                                <div className="profile-card-header-title">
                                    <span className="profile-card-icon">
                                        <FiUser aria-hidden="true" />
                                    </span>
                                    <div>
                                        <h2 id="profile-personal-heading">Personal Information</h2>
                                        <p>Your verified H&amp;B Fashion account details</p>
                                    </div>
                                </div>

                                {!isEditing && (
                                    <button
                                        type="button"
                                        className="profile-edit-btn"
                                        onClick={handleStartEdit}
                                        disabled={loadingProfile || saving}
                                    >
                                        <FiEdit2 aria-hidden="true" />
                                        <span>Edit Profile</span>
                                    </button>
                                )}
                            </div>

                            {loadingProfile && (
                                <div
                                    className="profile-status-banner is-loading"
                                    role="status"
                                    aria-live="polite"
                                >
                                    <span className="profile-inline-spinner" aria-hidden="true" />
                                    <span>Refreshing your profile details...</span>
                                </div>
                            )}

                            {fetchError && (
                                <div
                                    className="profile-status-banner is-error"
                                    role="alert"
                                    aria-live="assertive"
                                >
                                    <div className="profile-status-content">
                                        <FiAlertCircle aria-hidden="true" />
                                        <span>{fetchError}</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="profile-retry-btn"
                                        onClick={handleRetryProfile}
                                        disabled={loadingProfile}
                                    >
                                        <FiRefreshCw aria-hidden="true" />
                                        <span>Retry</span>
                                    </button>
                                </div>
                            )}

                            {feedback && (
                                <div
                                    className={`profile-status-banner is-${feedback.kind}`}
                                    role={feedback.kind === 'error' ? 'alert' : 'status'}
                                    aria-live={feedback.kind === 'error' ? 'assertive' : 'polite'}
                                >
                                    <div className="profile-status-content">
                                        {feedback.kind === 'success' ? (
                                            <FiCheckCircle aria-hidden="true" />
                                        ) : (
                                            <FiAlertCircle aria-hidden="true" />
                                        )}
                                        <span>{feedback.message}</span>
                                    </div>
                                </div>
                            )}

                            {isEditing ? (
                                <form
                                    className="profile-edit-form"
                                    onSubmit={handleSaveChanges}
                                    noValidate
                                >
                                    <div className="profile-form-field">
                                        <label htmlFor="profile-name">
                                            Full Name <span className="profile-required-mark">*</span>
                                        </label>
                                        <input
                                            id="profile-name"
                                            type="text"
                                            name="name"
                                            autoComplete="name"
                                            placeholder="Enter your full name"
                                            value={formData.name}
                                            onChange={handleFieldChange}
                                            disabled={saving}
                                            maxLength={80}
                                            required
                                        />
                                    </div>

                                    <div className="profile-form-field">
                                        <label htmlFor="profile-email">
                                            <span>Email Address</span>
                                            <span className="profile-readonly-badge">Read-only</span>
                                        </label>
                                        <input
                                            id="profile-email"
                                            type="email"
                                            name="email"
                                            value={displayEmail}
                                            readOnly
                                            aria-readonly="true"
                                            aria-describedby="profile-email-note"
                                            className="profile-input-readonly"
                                        />
                                        <p id="profile-email-note" className="profile-field-hint">
                                            Email address is linked to your account and cannot be modified.
                                        </p>
                                    </div>

                                    <div className="profile-form-field">
                                        <label htmlFor="profile-phone">Phone Number</label>
                                        <input
                                            id="profile-phone"
                                            type="tel"
                                            name="phone"
                                            autoComplete="tel"
                                            placeholder="e.g. 9876543210 or +91 9876543210"
                                            value={formData.phone}
                                            onChange={handleFieldChange}
                                            disabled={saving}
                                            maxLength={15}
                                            aria-describedby="profile-phone-note"
                                        />
                                        <p id="profile-phone-note" className="profile-field-hint">
                                            Optional. Enter 7 to 15 digits (for example, 9876543210 or +91 9876543210).
                                        </p>
                                    </div>

                                    <div className="profile-form-actions">
                                        <button
                                            type="submit"
                                            className="profile-save-btn"
                                            disabled={saving}
                                        >
                                            {saving ? 'Saving...' : 'Save Changes'}
                                        </button>
                                        <button
                                            type="button"
                                            className="profile-cancel-btn"
                                            onClick={handleCancelEdit}
                                            disabled={saving}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <dl className="profile-info-list">
                                    <div className="profile-info-row">
                                        <dt>
                                            <FiUser aria-hidden="true" />
                                            <span>Full Name</span>
                                        </dt>
                                        <dd>{displayName}</dd>
                                    </div>

                                    <div className="profile-info-row">
                                        <dt>
                                            <FiMail aria-hidden="true" />
                                            <span>Email Address</span>
                                        </dt>
                                        <dd>{displayEmail}</dd>
                                    </div>

                                    <div className="profile-info-row">
                                        <dt>
                                            <FiPhone aria-hidden="true" />
                                            <span>Phone Number</span>
                                        </dt>
                                        <dd className={displayPhone ? '' : 'is-muted'}>
                                            {displayPhone || 'Not provided'}
                                        </dd>
                                    </div>
                                </dl>
                            )}
                        </section>

                        {/* 2. Change Password */}
                        <section className="profile-card" aria-labelledby="profile-password-heading">
                            <div className="profile-card-header">
                                <span className="profile-card-icon">
                                    <FiLock aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 id="profile-password-heading">Change Password</h2>
                                    <p>Update your password to keep your account secure</p>
                                </div>
                            </div>

                            {isGoogleOnlyAccount ? (
                                <div className="profile-address-notice" role="status">
                                    <p className="profile-address-status">Google Sign-In Account</p>
                                    <p className="profile-address-hint">
                                        Your account currently uses Google Sign-In and does not have a
                                        local password. Continue signing in with Google to access your
                                        account.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {passwordFeedback && (
                                        <div
                                            className={`profile-status-banner is-${passwordFeedback.kind}`}
                                            role={passwordFeedback.kind === 'error' ? 'alert' : 'status'}
                                            aria-live={
                                                passwordFeedback.kind === 'error' ? 'assertive' : 'polite'
                                            }
                                        >
                                            <div className="profile-status-content">
                                                {passwordFeedback.kind === 'success' ? (
                                                    <FiCheckCircle aria-hidden="true" />
                                                ) : (
                                                    <FiAlertCircle aria-hidden="true" />
                                                )}
                                                <span>{passwordFeedback.message}</span>
                                            </div>
                                        </div>
                                    )}

                                    <form
                                        className="profile-edit-form"
                                        onSubmit={handleChangePassword}
                                        noValidate
                                    >
                                        <div className="profile-form-field">
                                            <label htmlFor="profile-current-password">
                                                Current Password{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <div className="profile-password-input-wrap">
                                                <input
                                                    id="profile-current-password"
                                                    type={
                                                        showPasswords.currentPassword
                                                            ? 'text'
                                                            : 'password'
                                                    }
                                                    name="currentPassword"
                                                    autoComplete="current-password"
                                                    placeholder="Enter your current password"
                                                    value={passwordForm.currentPassword}
                                                    onChange={handlePasswordFieldChange}
                                                    disabled={changingPassword}
                                                    required
                                                />
                                                <button
                                                    type="button"
                                                    className="profile-password-toggle"
                                                    onClick={() =>
                                                        togglePasswordVisibility('currentPassword')
                                                    }
                                                    disabled={changingPassword}
                                                    aria-label={
                                                        showPasswords.currentPassword
                                                            ? 'Hide current password'
                                                            : 'Show current password'
                                                    }
                                                    aria-pressed={showPasswords.currentPassword}
                                                >
                                                    {showPasswords.currentPassword ? (
                                                        <FiEyeOff aria-hidden="true" />
                                                    ) : (
                                                        <FiEye aria-hidden="true" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div className="profile-form-field">
                                            <label htmlFor="profile-new-password">
                                                New Password{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <div className="profile-password-input-wrap">
                                                <input
                                                    id="profile-new-password"
                                                    type={
                                                        showPasswords.newPassword ? 'text' : 'password'
                                                    }
                                                    name="newPassword"
                                                    autoComplete="new-password"
                                                    placeholder="Enter a new password"
                                                    value={passwordForm.newPassword}
                                                    onChange={handlePasswordFieldChange}
                                                    disabled={changingPassword}
                                                    aria-describedby="profile-new-password-note"
                                                    required
                                                />
                                                <button
                                                    type="button"
                                                    className="profile-password-toggle"
                                                    onClick={() =>
                                                        togglePasswordVisibility('newPassword')
                                                    }
                                                    disabled={changingPassword}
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
                                            <p
                                                id="profile-new-password-note"
                                                className="profile-field-hint"
                                            >
                                                Must be at least 6 characters and different from your
                                                current password.
                                            </p>
                                        </div>

                                        <div className="profile-form-field">
                                            <label htmlFor="profile-confirm-password">
                                                Confirm New Password{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <div className="profile-password-input-wrap">
                                                <input
                                                    id="profile-confirm-password"
                                                    type={
                                                        showPasswords.confirmPassword
                                                            ? 'text'
                                                            : 'password'
                                                    }
                                                    name="confirmPassword"
                                                    autoComplete="new-password"
                                                    placeholder="Re-enter your new password"
                                                    value={passwordForm.confirmPassword}
                                                    onChange={handlePasswordFieldChange}
                                                    disabled={changingPassword}
                                                    required
                                                />
                                                <button
                                                    type="button"
                                                    className="profile-password-toggle"
                                                    onClick={() =>
                                                        togglePasswordVisibility('confirmPassword')
                                                    }
                                                    disabled={changingPassword}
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
                                        </div>

                                        <div className="profile-form-actions">
                                            <button
                                                type="submit"
                                                className="profile-save-btn"
                                                disabled={changingPassword}
                                            >
                                                {changingPassword
                                                    ? 'Updating Password...'
                                                    : 'Update Password'}
                                            </button>
                                        </div>
                                    </form>
                                </>
                            )}
                        </section>

                        {/* 2 & 3. Quick Account Links: My Orders & My Wishlist */}
                        <section className="profile-card" aria-labelledby="profile-shortcuts-heading">
                            <div className="profile-card-header">
                                <span className="profile-card-icon">
                                    <FiPackage aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 id="profile-shortcuts-heading">Orders &amp; Saved Items</h2>
                                    <p>Access your order history and wishlist</p>
                                </div>
                            </div>

                            <div className="profile-menu-list">
                                <Link to="/my-orders" className="profile-menu-item">
                                    <span className="profile-menu-item-icon">
                                        <FiPackage aria-hidden="true" />
                                    </span>
                                    <span className="profile-menu-item-body">
                                        <strong>My Orders</strong>
                                        <span>View order status, totals, and delivery details</span>
                                    </span>
                                    <FiChevronRight className="profile-menu-arrow" aria-hidden="true" />
                                </Link>

                                <Link to="/wishlist" className="profile-menu-item">
                                    <span className="profile-menu-item-icon">
                                        <FiHeart aria-hidden="true" />
                                    </span>
                                    <span className="profile-menu-item-body">
                                        <strong>
                                            My Wishlist{' '}
                                            <span className="profile-count-pill">
                                                {wishlistCount}
                                            </span>
                                        </strong>
                                        <span>
                                            {wishlistCount === 0
                                                ? 'No saved items yet'
                                                : `${wishlistCount} saved ${
                                                      wishlistCount === 1 ? 'item' : 'items'
                                                  } ready to shop`}
                                        </span>
                                    </span>
                                    <FiChevronRight className="profile-menu-arrow" aria-hidden="true" />
                                </Link>
                            </div>
                        </section>

                        {/* 4. Saved Addresses Management */}
                        <section className="profile-card" aria-labelledby="profile-addresses-heading">
                            <div className="profile-card-header profile-card-header-split">
                                <div className="profile-card-header-title">
                                    <span className="profile-card-icon">
                                        <FiMapPin aria-hidden="true" />
                                    </span>
                                    <div>
                                        <h2 id="profile-addresses-heading">
                                            Saved Addresses{' '}
                                            <span className="profile-count-pill">
                                                {addresses.length}/{MAX_SAVED_ADDRESSES}
                                            </span>
                                        </h2>
                                        <p>Manage your delivery addresses for faster checkout</p>
                                    </div>
                                </div>

                                {!addressFormMode && (
                                    <button
                                        type="button"
                                        className="profile-edit-btn"
                                        onClick={handleStartCreateAddress}
                                        disabled={
                                            loadingAddresses ||
                                            savingAddress ||
                                            isAddressLimitReached
                                        }
                                    >
                                        <FiPlus aria-hidden="true" />
                                        <span>Add Address</span>
                                    </button>
                                )}
                            </div>

                            {isAddressLimitReached && !addressFormMode && (
                                <p className="profile-field-hint">
                                    Maximum limit of {MAX_SAVED_ADDRESSES} saved addresses reached.
                                    Edit or remove an existing address to add a new one.
                                </p>
                            )}

                            {loadingAddresses && (
                                <div
                                    className="profile-status-banner is-loading"
                                    role="status"
                                    aria-live="polite"
                                >
                                    <span className="profile-inline-spinner" aria-hidden="true" />
                                    <span>Loading your saved addresses...</span>
                                </div>
                            )}

                            {addressesError && (
                                <div
                                    className="profile-status-banner is-error"
                                    role="alert"
                                    aria-live="assertive"
                                >
                                    <div className="profile-status-content">
                                        <FiAlertCircle aria-hidden="true" />
                                        <span>{addressesError}</span>
                                    </div>
                                    <button
                                        type="button"
                                        className="profile-retry-btn"
                                        onClick={handleRetryAddresses}
                                        disabled={loadingAddresses}
                                    >
                                        <FiRefreshCw aria-hidden="true" />
                                        <span>Retry</span>
                                    </button>
                                </div>
                            )}

                            {addressFeedback && (
                                <div
                                    className={`profile-status-banner is-${addressFeedback.kind}`}
                                    role={addressFeedback.kind === 'error' ? 'alert' : 'status'}
                                    aria-live={
                                        addressFeedback.kind === 'error' ? 'assertive' : 'polite'
                                    }
                                >
                                    <div className="profile-status-content">
                                        {addressFeedback.kind === 'success' ? (
                                            <FiCheckCircle aria-hidden="true" />
                                        ) : (
                                            <FiAlertCircle aria-hidden="true" />
                                        )}
                                        <span>{addressFeedback.message}</span>
                                    </div>
                                </div>
                            )}

                            {addressFormMode ? (
                                <form
                                    className="profile-edit-form"
                                    onSubmit={handleSaveAddress}
                                    noValidate
                                >
                                    <div className="profile-address-form-grid">
                                        <div className="profile-form-field">
                                            <label htmlFor="address-full-name">
                                                Full Name{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <input
                                                id="address-full-name"
                                                type="text"
                                                name="fullName"
                                                autoComplete="name"
                                                placeholder="Recipient full name"
                                                value={addressForm.fullName}
                                                onChange={handleAddressFieldChange}
                                                disabled={savingAddress}
                                                maxLength={80}
                                                required
                                            />
                                        </div>

                                        <div className="profile-form-field">
                                            <label htmlFor="address-phone">
                                                Phone Number{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <input
                                                id="address-phone"
                                                type="tel"
                                                name="phone"
                                                autoComplete="tel"
                                                placeholder="e.g. 9876543210"
                                                value={addressForm.phone}
                                                onChange={handleAddressFieldChange}
                                                disabled={savingAddress}
                                                maxLength={15}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="profile-form-field">
                                        <label htmlFor="address-line">
                                            Address Line (House/Flat, Street, Area){' '}
                                            <span className="profile-required-mark">*</span>
                                        </label>
                                        <textarea
                                            id="address-line"
                                            name="addressLine"
                                            autoComplete="street-address"
                                            placeholder="House/Flat No., Building, Street, Locality"
                                            value={addressForm.addressLine}
                                            onChange={handleAddressFieldChange}
                                            disabled={savingAddress}
                                            maxLength={300}
                                            rows={3}
                                            required
                                        />
                                    </div>

                                    <div className="profile-address-form-grid">
                                        <div className="profile-form-field">
                                            <label htmlFor="address-landmark">
                                                Landmark (Optional)
                                            </label>
                                            <input
                                                id="address-landmark"
                                                type="text"
                                                name="landmark"
                                                placeholder="Near school, metro station, etc."
                                                value={addressForm.landmark}
                                                onChange={handleAddressFieldChange}
                                                disabled={savingAddress}
                                                maxLength={120}
                                            />
                                        </div>

                                        <div className="profile-form-field">
                                            <label htmlFor="address-pincode">
                                                6-Digit PIN Code{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <input
                                                id="address-pincode"
                                                type="text"
                                                name="pincode"
                                                inputMode="numeric"
                                                autoComplete="postal-code"
                                                placeholder="e.g. 560038"
                                                value={addressForm.pincode}
                                                onChange={handleAddressFieldChange}
                                                disabled={savingAddress}
                                                maxLength={6}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="profile-address-form-grid">
                                        <div className="profile-form-field">
                                            <label htmlFor="address-state">
                                                State / Union Territory{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <CustomSelect
                                                id="address-state"
                                                name="state"
                                                ariaLabel="State or Union Territory"
                                                options={INDIAN_STATES}
                                                value={addressForm.state}
                                                placeholder="Select State / Union Territory"
                                                onChange={handleAddressStateChange}
                                                disabled={savingAddress}
                                            />
                                        </div>

                                        <div className="profile-form-field">
                                            <label htmlFor="address-city">
                                                City / District{' '}
                                                <span className="profile-required-mark">*</span>
                                            </label>
                                            <CustomSelect
                                                key={addressForm.state || 'address-no-state'}
                                                id="address-city"
                                                name="city"
                                                ariaLabel="City or District"
                                                options={availableAddressCities}
                                                value={addressForm.city}
                                                placeholder={
                                                    addressForm.state
                                                        ? 'Select City / District'
                                                        : 'Select State First'
                                                }
                                                onChange={handleAddressFieldChange}
                                                disabled={savingAddress || !addressForm.state}
                                            />
                                        </div>
                                    </div>

                                    <div className="profile-form-field">
                                        <span className="profile-field-group-label">
                                            Address Type
                                        </span>
                                        <div
                                            className="profile-address-type-group"
                                            role="radiogroup"
                                            aria-label="Address type"
                                        >
                                            {ADDRESS_TYPES.map((typeOption) => {
                                                const active =
                                                    addressForm.addressType === typeOption;
                                                return (
                                                    <button
                                                        key={typeOption}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={active}
                                                        className={`profile-address-type-btn${active ? ' is-selected' : ''}`}
                                                        onClick={() =>
                                                            setAddressForm((prev) => ({
                                                                ...prev,
                                                                addressType: typeOption
                                                            }))
                                                        }
                                                        disabled={savingAddress}
                                                    >
                                                        {typeOption === 'Home' && (
                                                            <FiHome aria-hidden="true" />
                                                        )}
                                                        {typeOption === 'Work' && (
                                                            <FiBriefcase aria-hidden="true" />
                                                        )}
                                                        {typeOption === 'Other' && (
                                                            <FiMapPin aria-hidden="true" />
                                                        )}
                                                        <span>{typeOption}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <label className="profile-checkbox-row" htmlFor="address-is-default">
                                        <input
                                            id="address-is-default"
                                            type="checkbox"
                                            name="isDefault"
                                            checked={
                                                addresses.length === 0 &&
                                                addressFormMode === 'create'
                                                    ? true
                                                    : addressForm.isDefault
                                            }
                                            onChange={handleAddressFieldChange}
                                            disabled={
                                                savingAddress ||
                                                (addresses.length === 0 &&
                                                    addressFormMode === 'create')
                                            }
                                        />
                                        <span>Set as my default shipping address</span>
                                    </label>

                                    <div className="profile-form-actions">
                                        <button
                                            type="submit"
                                            className="profile-save-btn"
                                            disabled={savingAddress}
                                        >
                                            {savingAddress
                                                ? 'Saving Address...'
                                                : addressFormMode === 'edit'
                                                  ? 'Update Address'
                                                  : 'Save Address'}
                                        </button>
                                        <button
                                            type="button"
                                            className="profile-cancel-btn"
                                            onClick={handleCancelAddressForm}
                                            disabled={savingAddress}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            ) : !loadingAddresses && addresses.length === 0 && !addressesError ? (
                                <div className="profile-address-notice">
                                    <p className="profile-address-status">No saved addresses yet</p>
                                    <p className="profile-address-hint">
                                        Add your Home, Work, or Other delivery addresses to prefill
                                        shipping details quickly during checkout.
                                    </p>
                                </div>
                            ) : (
                                <div className="profile-address-list">
                                    {addresses.map((address) => {
                                        const isBusy = addressActionId === address.id;
                                        return (
                                            <article
                                                key={address.id}
                                                className={`profile-address-item${address.isDefault ? ' is-default' : ''}`}
                                            >
                                                <div className="profile-address-item-top">
                                                    <div className="profile-address-badges">
                                                        <span className="profile-address-type-pill">
                                                            {address.addressType}
                                                        </span>
                                                        {address.isDefault && (
                                                            <span className="profile-default-pill">
                                                                <FiCheck aria-hidden="true" />
                                                                <span>Default</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="profile-address-item-body">
                                                    <strong>{address.fullName}</strong>
                                                    <p>{address.addressLine}</p>
                                                    {address.landmark && (
                                                        <p className="profile-address-landmark">
                                                            Landmark: {address.landmark}
                                                        </p>
                                                    )}
                                                    <p>
                                                        {address.city}, {address.state} –{' '}
                                                        {address.pincode}
                                                    </p>
                                                    <p className="profile-address-phone">
                                                        Phone: {address.phone}
                                                    </p>
                                                </div>

                                                <div className="profile-address-actions">
                                                    {!address.isDefault && (
                                                        <button
                                                            type="button"
                                                            className="profile-address-action-btn"
                                                            onClick={() =>
                                                                handleSetDefaultAddress(address.id)
                                                            }
                                                            disabled={Boolean(addressActionId)}
                                                        >
                                                            {isBusy
                                                                ? 'Updating...'
                                                                : 'Set as Default'}
                                                        </button>
                                                    )}

                                                    <button
                                                        type="button"
                                                        className="profile-address-action-btn"
                                                        onClick={() =>
                                                            handleStartEditAddress(address)
                                                        }
                                                        disabled={Boolean(addressActionId)}
                                                    >
                                                        <FiEdit2 aria-hidden="true" />
                                                        <span>Edit</span>
                                                    </button>

                                                    {confirmingDeleteId !== address.id && (
                                                        <button
                                                            type="button"
                                                            className="profile-address-action-btn is-danger"
                                                            onClick={() => {
                                                                setAddressFeedback(null);
                                                                setConfirmingDeleteId(address.id);
                                                            }}
                                                            disabled={Boolean(addressActionId)}
                                                        >
                                                            <FiTrash2 aria-hidden="true" />
                                                            <span>Delete</span>
                                                        </button>
                                                    )}
                                                </div>

                                                {confirmingDeleteId === address.id && (
                                                    <div
                                                        className="profile-address-delete-confirm"
                                                        role="region"
                                                        aria-label={`Confirm deletion for ${address.fullName}`}
                                                    >
                                                        <span>Delete this address?</span>
                                                        <div className="profile-address-delete-btns">
                                                            <button
                                                                type="button"
                                                                className="profile-address-confirm-delete-btn"
                                                                onClick={() =>
                                                                    handleConfirmDeleteAddress(
                                                                        address.id
                                                                    )
                                                                }
                                                                disabled={isBusy}
                                                            >
                                                                {isBusy
                                                                    ? 'Deleting...'
                                                                    : 'Yes, Delete'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="profile-address-keep-btn"
                                                                onClick={() =>
                                                                    setConfirmingDeleteId(null)
                                                                }
                                                                disabled={isBusy}
                                                            >
                                                                Keep
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            )}
                        </section>

                        {/* 5. Logout */}
                        <section className="profile-card profile-logout-card" aria-labelledby="profile-session-heading">
                            <div className="profile-card-header">
                                <span className="profile-card-icon">
                                    <FiLogOut aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 id="profile-session-heading">Account Session</h2>
                                    <p>Sign out of your current H&amp;B Fashion session</p>
                                </div>
                            </div>

                            <button
                                type="button"
                                className="profile-logout-btn"
                                onClick={handleLogout}
                            >
                                <FiLogOut aria-hidden="true" />
                                <span>Logout</span>
                            </button>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Profile;
