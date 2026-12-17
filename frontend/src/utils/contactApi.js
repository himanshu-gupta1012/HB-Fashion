const API_BASE_URL = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

/**
 * Submits a contact inquiry to POST /api/contact and normalizes API and network errors.
 */
export const submitContactMessage = async (payload) => {
    const cleanPayload = {
        name: typeof payload?.name === 'string' ? payload.name.trim() : '',
        email: typeof payload?.email === 'string' ? payload.email.trim() : '',
        subject: typeof payload?.subject === 'string' ? payload.subject.trim() : '',
        message: typeof payload?.message === 'string' ? payload.message.trim() : ''
    };

    let response;
    try {
        response = await fetch(`${API_BASE_URL}/api/contact`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(cleanPayload)
        });
    } catch {
        throw new Error(
            'Unable to connect to the server. Please make sure the backend is running and try again.'
        );
    }

    let data;
    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (!response.ok) {
        const error = new Error(data.message || 'Unable to send your message. Please try again.');
        error.status = response.status;
        throw error;
    }

    return data;
};
