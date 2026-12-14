import nodemailer from 'nodemailer';

const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DISPLAY_FROM_REGEX = /^[^<>\r\n]*<([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>$/;
const HEADER_INJECTION_REGEX = /[\r\n]/;

const parsePort = (rawPort) => {
    if (typeof rawPort === 'number') {
        return Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : null;
    }

    if (typeof rawPort === 'string' && /^\d+$/.test(rawPort.trim())) {
        const parsed = Number.parseInt(rawPort.trim(), 10);
        return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : null;
    }

    return null;
};

const parseSecureFlag = (rawSecure, port) => {
    if (typeof rawSecure === 'boolean') {
        return { valid: true, value: rawSecure };
    }

    if (rawSecure === undefined || rawSecure === null || String(rawSecure).trim() === '') {
        return { valid: true, value: port === 465 };
    }

    const normalized = String(rawSecure).trim().toLowerCase();
    if (normalized === 'true') {
        return { valid: true, value: true };
    }
    if (normalized === 'false') {
        return { valid: true, value: false };
    }

    return { valid: false, value: false };
};

const isValidFromAddress = (rawFrom) => {
    if (typeof rawFrom !== 'string') return false;
    const trimmed = rawFrom.trim();
    if (!trimmed || HEADER_INJECTION_REGEX.test(trimmed)) return false;

    if (EMAIL_ADDRESS_REGEX.test(trimmed)) {
        return true;
    }

    const displayMatch = trimmed.match(DISPLAY_FROM_REGEX);
    return Boolean(displayMatch && EMAIL_ADDRESS_REGEX.test(displayMatch[1]));
};

const validateRecipientList = (rawTo) => {
    const candidates = Array.isArray(rawTo) ? rawTo : [rawTo];
    if (candidates.length === 0) {
        return { valid: false, message: 'Recipient email address is required.' };
    }

    const normalized = [];
    for (const entry of candidates) {
        if (typeof entry !== 'string') {
            return { valid: false, message: 'Please provide a valid recipient email address.' };
        }

        const trimmed = entry.trim();
        if (!trimmed || HEADER_INJECTION_REGEX.test(trimmed) || !EMAIL_ADDRESS_REGEX.test(trimmed)) {
            return { valid: false, message: 'Please provide a valid recipient email address.' };
        }
        normalized.push(trimmed);
    }

    return {
        valid: true,
        value: Array.isArray(rawTo) ? normalized : normalized[0]
    };
};

const sanitizeLogMessage = (error, secretValues = []) => {
    const raw = typeof error?.message === 'string' && error.message.trim()
        ? error.message.trim()
        : 'Unknown SMTP delivery error';

    let sanitized = raw.replace(/[\r\n]+/g, ' ');
    for (const secret of secretValues) {
        if (typeof secret === 'string' && secret.length >= 3) {
            sanitized = sanitized.split(secret).join('[REDACTED]');
        }
    }
    return sanitized;
};

/**
 * Validates SMTP environment configuration without throwing or exposing secrets.
 */
export const validateEmailConfig = (env = process.env) => {
    const source = env && typeof env === 'object' ? env : {};
    const host = typeof source.SMTP_HOST === 'string' ? source.SMTP_HOST.trim() : '';
    const user = typeof source.SMTP_USER === 'string' ? source.SMTP_USER.trim() : '';
    const pass = typeof source.SMTP_PASS === 'string' ? source.SMTP_PASS.trim() : '';
    const from = typeof source.EMAIL_FROM === 'string' ? source.EMAIL_FROM.trim() : '';
    const rawPort = source.SMTP_PORT;
    const port = parsePort(rawPort);
    const secureResult = parseSecureFlag(source.SMTP_SECURE, port);

    const missing = [];
    const invalid = [];

    if (!host || HEADER_INJECTION_REGEX.test(host)) {
        if (!host) missing.push('SMTP_HOST');
        else invalid.push('SMTP_HOST');
    }

    if (rawPort === undefined || rawPort === null || String(rawPort).trim() === '') {
        missing.push('SMTP_PORT');
    } else if (port === null) {
        invalid.push('SMTP_PORT');
    }

    if (!secureResult.valid) {
        invalid.push('SMTP_SECURE');
    }

    if (!user) {
        missing.push('SMTP_USER');
    }

    if (!pass) {
        missing.push('SMTP_PASS');
    }

    if (!from) {
        missing.push('EMAIL_FROM');
    } else if (!isValidFromAddress(from)) {
        invalid.push('EMAIL_FROM');
    }

    if (missing.length > 0 || invalid.length > 0) {
        const parts = [];
        if (missing.length > 0) {
            parts.push(`Missing SMTP configuration: ${missing.join(', ')}`);
        }
        if (invalid.length > 0) {
            parts.push(`Invalid SMTP configuration: ${invalid.join(', ')}`);
        }

        return {
            valid: false,
            missing,
            invalid,
            message: `${parts.join('. ')}.`
        };
    }

    return {
        valid: true,
        config: {
            host,
            port,
            secure: secureResult.value,
            auth: {
                user,
                pass
            },
            from
        }
    };
};

/**
 * Lazily validates SMTP settings and constructs a Nodemailer transport.
 * Never opens an SMTP connection during module import or app startup.
 */
export const createEmailTransport = ({
    env = process.env,
    createTransportImpl = nodemailer.createTransport
} = {}) => {
    const validation = validateEmailConfig(env);
    if (!validation.valid) {
        return {
            ok: false,
            configured: false,
            code: 'EMAIL_NOT_CONFIGURED',
            message: validation.message,
            missing: validation.missing,
            invalid: validation.invalid
        };
    }

    const { host, port, secure, auth, from } = validation.config;
    const transport = createTransportImpl({
        host,
        port,
        secure,
        auth,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000
    });

    return {
        ok: true,
        configured: true,
        from,
        transport,
        secrets: [auth.user, auth.pass]
    };
};

/**
 * Sends an email via Nodemailer using validated SMTP configuration and
 * returns a normalized `{ success, ... }` result without throwing or logging secrets.
 */
export const sendEmail = async (
    { to, subject, text, html } = {},
    options = {}
) => {
    const recipientResult = validateRecipientList(to);
    if (!recipientResult.valid) {
        return {
            success: false,
            code: 'INVALID_RECIPIENT',
            message: recipientResult.message
        };
    }

    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    if (!cleanSubject || HEADER_INJECTION_REGEX.test(cleanSubject)) {
        return {
            success: false,
            code: 'INVALID_SUBJECT',
            message: 'A valid email subject is required.'
        };
    }

    const cleanText = typeof text === 'string' ? text : '';
    const cleanHtml = typeof html === 'string' ? html : '';
    if (!cleanText.trim() && !cleanHtml.trim()) {
        return {
            success: false,
            code: 'INVALID_EMAIL_CONTENT',
            message: 'Email text or HTML content is required.'
        };
    }

    const env = options.env || process.env;
    const logger = options.logger || console;

    let transport = options.transport || null;
    let from = typeof options.from === 'string' ? options.from.trim() : '';
    let secretsToRedact = [];

    if (transport) {
        const fallbackFrom = typeof env?.EMAIL_FROM === 'string' ? env.EMAIL_FROM.trim() : '';
        if (!from) {
            from = fallbackFrom;
        }
        if (!isValidFromAddress(from)) {
            return {
                success: false,
                code: 'EMAIL_NOT_CONFIGURED',
                message: 'Missing or invalid SMTP configuration: EMAIL_FROM.'
            };
        }
        secretsToRedact = [env?.SMTP_USER, env?.SMTP_PASS];
    } else {
        const transportResult = createEmailTransport({
            env,
            createTransportImpl: options.createTransportImpl || nodemailer.createTransport
        });

        if (!transportResult.ok) {
            return {
                success: false,
                code: transportResult.code,
                message: transportResult.message
            };
        }

        transport = transportResult.transport;
        from = transportResult.from;
        secretsToRedact = transportResult.secrets;
    }

    try {
        const info = await transport.sendMail({
            from,
            to: recipientResult.value,
            subject: cleanSubject,
            ...(cleanText.trim() ? { text: cleanText } : {}),
            ...(cleanHtml.trim() ? { html: cleanHtml } : {})
        });

        return {
            success: true,
            messageId: info?.messageId || null,
            accepted: Array.isArray(info?.accepted) ? info.accepted : [],
            rejected: Array.isArray(info?.rejected) ? info.rejected : []
        };
    } catch (error) {
        const safeErrorCode =
            typeof error?.code === 'string' && error.code.trim()
                ? error.code.trim()
                : 'EMAIL_DELIVERY_FAILED';
        const safeReason = sanitizeLogMessage(error, secretsToRedact);

        if (typeof logger?.error === 'function') {
            logger.error(`Email delivery failed (${safeErrorCode}): ${safeReason}`);
        }

        return {
            success: false,
            code: safeErrorCode,
            message: 'Unable to send email right now. Please try again later.'
        };
    }
};

/**
 * Creates a pre-configured email service instance for dependency injection in
 * future controllers/services and automated unit tests.
 */
export const createEmailService = (defaultOptions = {}) => ({
    validateConfig: (envOverride) =>
        validateEmailConfig(envOverride || defaultOptions.env || process.env),
    sendEmail: (payload, callOptions = {}) =>
        sendEmail(payload, { ...defaultOptions, ...callOptions })
});
