import { useRef, useState } from 'react';
import './Contact.css';
import { FaLocationDot } from 'react-icons/fa6';
import { FaEnvelope, FaPhone } from 'react-icons/fa';
import { submitContactMessage } from '../../utils/contactApi';

const INITIAL_FORM_STATE = {
  name: '',
  email: '',
  subject: '',
  message: ''
};

const Contact = () => {
  const [formData, setFormData] = useState(INITIAL_FORM_STATE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const submittingRef = useRef(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
    if (error) setError('');
    if (successMessage) setSuccessMessage('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || submittingRef.current) return;

    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();
    const trimmedSubject = formData.subject.trim();
    const trimmedMessage = formData.message.trim();

    if (trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (trimmedSubject.length < 3) {
      setError('Please enter a subject (at least 3 characters).');
      return;
    }
    if (trimmedMessage.length < 10) {
      setError('Please write a message of at least 10 characters.');
      return;
    }

    setError('');
    setSuccessMessage('');
    submittingRef.current = true;
    setLoading(true);

    try {
      const data = await submitContactMessage({
        name: trimmedName,
        email: trimmedEmail,
        subject: trimmedSubject,
        message: trimmedMessage
      });

      setFormData(INITIAL_FORM_STATE);
      setSuccessMessage(
        data.message || 'Thank you! Your message has been sent successfully.'
      );
    } catch (err) {
      setError(err.message || 'Unable to send your message. Please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="contact-page">
      {/* Hero Section */}
      <section className="contact-hero">
        <p>WE ARE HERE TO HELP</p>
        <h1>Contact <span>Us</span></h1>
        <h3>Have a question? We&apos;d love to hear from you.</h3>
      </section>

      {/* Contact Content */}
      <section className="contact-container">
        <div className="contact-info">
          <h2>Get in Touch</h2>
          <p className="contact-description">
            Whether you have a question about our products,
            orders or anything else, our team is ready to help.
          </p>

          <div className="contact-info-card">
            <div className="contact-icon"><FaEnvelope /></div>
            <div>
              <h3>Email Us</h3>
              <p>support@hbfashion.com</p>
            </div>
          </div>

          <div className="contact-info-card">
            <div className="contact-icon"><FaPhone /></div>
            <div>
              <h3>Call Us</h3>
              <p>+91 98765 43210</p>
            </div>
          </div>

          <div className="contact-info-card">
            <div className="contact-icon"><FaLocationDot /></div>
            <div>
              <h3>Visit Us</h3>
              <p>Lucknow, Uttar Pradesh, India</p>
            </div>
          </div>
        </div>

        {/* Contact Form */}
        <div className="contact-form-box">
          <h2>Send Us a Message</h2>

          <form onSubmit={handleSubmit}>
            <div className="contact-form-row">
              <div className="contact-input-group">
                <label htmlFor="contact-name">Your Name</label>
                <input
                  id="contact-name"
                  type="text"
                  name="name"
                  placeholder="Enter your name"
                  value={formData.name}
                  onChange={handleChange}
                  disabled={loading}
                  minLength={2}
                  maxLength={80}
                  required
                />
              </div>

              <div className="contact-input-group">
                <label htmlFor="contact-email">Email Address</label>
                <input
                  id="contact-email"
                  type="email"
                  name="email"
                  placeholder="Enter your email"
                  value={formData.email}
                  onChange={handleChange}
                  disabled={loading}
                  maxLength={160}
                  required
                />
              </div>
            </div>

            <div className="contact-input-group">
              <label htmlFor="contact-subject">Subject</label>
              <input
                id="contact-subject"
                type="text"
                name="subject"
                placeholder="What is this about?"
                value={formData.subject}
                onChange={handleChange}
                disabled={loading}
                minLength={3}
                maxLength={150}
                required
              />
            </div>

            <div className="contact-input-group">
              <label htmlFor="contact-message">Your Message</label>
              <textarea
                id="contact-message"
                name="message"
                rows="5"
                placeholder="Write your message here..."
                value={formData.message}
                onChange={handleChange}
                disabled={loading}
                minLength={10}
                maxLength={2000}
                required
              ></textarea>
            </div>

            {error && (
              <p className="contact-status is-error" role="alert">
                {error}
              </p>
            )}

            {successMessage && (
              <p className="contact-status is-success" role="status">
                {successMessage}
              </p>
            )}

            <button type="submit" disabled={loading}>
              {loading ? 'SENDING MESSAGE...' : 'SEND MESSAGE'}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
};

export default Contact;
