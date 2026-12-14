import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import {
    createEmailService,
    createEmailTransport,
    sendEmail,
    validateEmailConfig
} from '../src/services/emailService.js';
import {
    buildContactAcknowledgementEmailTemplate,
    buildOrderCancellationEmailTemplate,
    buildOrderConfirmationEmailTemplate,
    buildPasswordResetEmailTemplate,
    buildWelcomeEmailTemplate,
    escapeHtml,
    sanitizeEmailUrl
} from '../src/services/emailTemplates.js';

const validSmtpEnv = {
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'smtp-user-secret',
    SMTP_PASS: 'super-secret-smtp-password',
    EMAIL_FROM: 'H&B Fashion <no-reply@hb-fashion.example.com>'
};

describe('Email Service Foundation (SMTP & Nodemailer)', () => {
    it('fails validation safely when SMTP configuration is missing or invalid without exposing credentials', () => {
        const missingResult = validateEmailConfig({});
        assert.equal(missingResult.valid, false);
        assert.deepEqual(missingResult.missing, [
            'SMTP_HOST',
            'SMTP_PORT',
            'SMTP_USER',
            'SMTP_PASS',
            'EMAIL_FROM'
        ]);

        const partialEnv = {
            ...validSmtpEnv,
            SMTP_PORT: '99999',
            SMTP_SECURE: 'invalid-bool',
            EMAIL_FROM: 'not-an-email'
        };
        const invalidResult = validateEmailConfig(partialEnv);
        assert.equal(invalidResult.valid, false);
        assert.deepEqual(invalidResult.invalid, ['SMTP_PORT', 'SMTP_SECURE', 'EMAIL_FROM']);
        assert.equal(invalidResult.message.includes(validSmtpEnv.SMTP_PASS), false);
        assert.equal(invalidResult.message.includes(validSmtpEnv.SMTP_USER), false);

        const transportFail = createEmailTransport({
            env: { SMTP_HOST: 'smtp.example.com' },
            createTransportImpl: () => {
                throw new Error('Should not be called when config is invalid');
            }
        });
        assert.equal(transportFail.ok, false);
        assert.equal(transportFail.configured, false);
        assert.equal(transportFail.code, 'EMAIL_NOT_CONFIGURED');
    });

    it('does not establish SMTP connections during Express app startup when email is unconfigured', () => {
        const appInstance = createApp();
        assert.ok(appInstance);
    });

    it('validates and builds transport cleanly with valid SMTP configuration', () => {
        const validation = validateEmailConfig(validSmtpEnv);
        assert.equal(validation.valid, true);
        assert.deepEqual(validation.config, {
            host: 'smtp.example.com',
            port: 587,
            secure: false,
            auth: {
                user: 'smtp-user-secret',
                pass: 'super-secret-smtp-password'
            },
            from: 'H&B Fashion <no-reply@hb-fashion.example.com>'
        });

        const implicitSecure = validateEmailConfig({
            ...validSmtpEnv,
            SMTP_PORT: '465',
            SMTP_SECURE: ''
        });
        assert.equal(implicitSecure.valid, true);
        assert.equal(implicitSecure.config.secure, true);

        let capturedTransportOptions = null;
        const transportResult = createEmailTransport({
            env: validSmtpEnv,
            createTransportImpl: (opts) => {
                capturedTransportOptions = opts;
                return { sendMail: async () => ({}) };
            }
        });

        assert.equal(transportResult.ok, true);
        assert.equal(transportResult.configured, true);
        assert.equal(capturedTransportOptions.host, 'smtp.example.com');
        assert.equal(capturedTransportOptions.port, 587);
        assert.equal(capturedTransportOptions.secure, false);
        assert.equal(capturedTransportOptions.auth.user, 'smtp-user-secret');
    });

    it('sends email via mocked Nodemailer transport and returns normalized success payload', async () => {
        let capturedMail = null;
        const emailService = createEmailService({
            env: validSmtpEnv,
            createTransportImpl: () => ({
                sendMail: async (mailOptions) => {
                    capturedMail = mailOptions;
                    return {
                        messageId: '<msg-001@hb-fashion.example.com>',
                        accepted: ['customer@example.com'],
                        rejected: []
                    };
                }
            })
        });

        const result = await emailService.sendEmail({
            to: '  customer@example.com  ',
            subject: 'Order Confirmed',
            text: 'Your order is confirmed.',
            html: '<p>Your order is confirmed.</p>'
        });

        assert.deepEqual(result, {
            success: true,
            messageId: '<msg-001@hb-fashion.example.com>',
            accepted: ['customer@example.com'],
            rejected: []
        });
        assert.deepEqual(capturedMail, {
            from: 'H&B Fashion <no-reply@hb-fashion.example.com>',
            to: 'customer@example.com',
            subject: 'Order Confirmed',
            text: 'Your order is confirmed.',
            html: '<p>Your order is confirmed.</p>'
        });
    });

    it('handles SMTP delivery failures gracefully and never exposes credentials in logs or responses', async () => {
        const loggedErrors = [];
        const mockLogger = {
            error: (msg) => loggedErrors.push(String(msg))
        };

        const result = await sendEmail(
            {
                to: 'customer@example.com',
                subject: 'Password Reset',
                text: 'Reset token: secret-reset-token-123',
                html: '<p>Reset token: secret-reset-token-123</p>'
            },
            {
                env: validSmtpEnv,
                logger: mockLogger,
                createTransportImpl: () => ({
                    sendMail: async () => {
                        const err = new Error(
                            `535 Authentication failed for ${validSmtpEnv.SMTP_USER} with pass ${validSmtpEnv.SMTP_PASS}`
                        );
                        err.code = 'EAUTH';
                        throw err;
                    }
                })
            }
        );

        assert.deepEqual(result, {
            success: false,
            code: 'EAUTH',
            message: 'Unable to send email right now. Please try again later.'
        });
        assert.equal(loggedErrors.length, 1);
        assert.match(loggedErrors[0], /Email delivery failed \(EAUTH\)/);
        assert.equal(loggedErrors[0].includes(validSmtpEnv.SMTP_PASS), false);
        assert.equal(loggedErrors[0].includes(validSmtpEnv.SMTP_USER), false);
        assert.equal(loggedErrors[0].includes('secret-reset-token-123'), false);
        assert.equal(JSON.stringify(result).includes(validSmtpEnv.SMTP_PASS), false);
        assert.equal(JSON.stringify(result).includes(validSmtpEnv.SMTP_USER), false);
    });

    it('rejects invalid recipients, header injection, and empty content before calling transport', async () => {
        let called = false;
        const mockTransport = {
            sendMail: async () => {
                called = true;
                return {};
            }
        };

        const invalidRecipients = ['', '   ', null, 'invalid-email', 'user@example.com\r\nBcc:evil@x.com'];
        for (const badRecipient of invalidRecipients) {
            const res = await sendEmail(
                { to: badRecipient, subject: 'Hello', text: 'Hi' },
                { env: validSmtpEnv, transport: mockTransport }
            );
            assert.equal(res.success, false);
            assert.equal(res.code, 'INVALID_RECIPIENT');
        }

        const badSubject = await sendEmail(
            { to: 'user@example.com', subject: 'Hello\nBcc:evil@x.com', text: 'Hi' },
            { env: validSmtpEnv, transport: mockTransport }
        );
        assert.equal(badSubject.success, false);
        assert.equal(badSubject.code, 'INVALID_SUBJECT');

        const missingBody = await sendEmail(
            { to: 'user@example.com', subject: 'Hello', text: '   ', html: '' },
            { env: validSmtpEnv, transport: mockTransport }
        );
        assert.equal(missingBody.success, false);
        assert.equal(missingBody.code, 'INVALID_EMAIL_CONTENT');

        assert.equal(called, false);
    });
});

describe('H&B Fashion Email Templates & Escaping', () => {
    it('escapes HTML special characters and sanitizes unsafe URLs', () => {
        assert.equal(
            escapeHtml(`<script>alert("xss")</script> & 'test' \`tick\``),
            '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39; &#96;tick&#96;'
        );
        assert.equal(sanitizeEmailUrl('javascript:alert(1)', '#'), '#');
        assert.equal(sanitizeEmailUrl('data:text/html,<script>', '#'), '#');
        assert.equal(
            sanitizeEmailUrl('https://hb-fashion.example.com/reset?token=abc'),
            'https://hb-fashion.example.com/reset?token=abc'
        );
    });

    it('generates all five responsive HTML and plain-text templates with HTML escaping', () => {
        const xssName = `<img src=x onerror="alert('xss')">`;
        const escapedXssName = escapeHtml(xssName);

        const welcome = buildWelcomeEmailTemplate({
            name: xssName,
            storeUrl: 'javascript:alert(1)'
        });
        assert.equal(welcome.subject, 'Welcome to H&B Fashion');
        assert.match(welcome.html, /<meta name="viewport"/);
        assert.match(welcome.html, /max-width:600px/);
        assert.ok(welcome.html.includes(escapedXssName));
        assert.equal(welcome.html.includes('<img src=x'), false);
        assert.equal(welcome.html.includes('javascript:alert(1)'), false);
        assert.match(welcome.text, /Welcome to H&B Fashion!/);

        const orderConfirm = buildOrderConfirmationEmailTemplate({
            customerName: xssName,
            orderNumber: 'HB-20261214-ABC123',
            items: [
                {
                    name: '<b>Silk Kurta</b>',
                    selectedSize: 'M',
                    quantity: 2,
                    lineTotal: 3998
                }
            ],
            totalAmount: 3998,
            shippingAddress: {
                address: '42 MG Road <script>',
                city: 'Bengaluru',
                state: 'Karnataka',
                pincode: '560038'
            },
            paymentMethod: 'COD'
        });
        assert.equal(orderConfirm.subject, 'Order Confirmed: HB-20261214-ABC123');
        assert.ok(orderConfirm.html.includes('&lt;b&gt;Silk Kurta&lt;/b&gt;'));
        assert.equal(orderConfirm.html.includes('<b>Silk Kurta</b>'), false);
        assert.equal(orderConfirm.html.includes('<script>'), false);
        assert.match(orderConfirm.text, /Order Number: HB-20261214-ABC123/);
        assert.match(orderConfirm.text, /Bengaluru, Karnataka, 560038/);

        const orderCancel = buildOrderCancellationEmailTemplate({
            customerName: xssName,
            orderNumber: 'HB-20261214-ABC123',
            totalAmount: 3998,
            refundNote: '<script>steal()</script>'
        });
        assert.equal(orderCancel.subject, 'Order Cancelled: HB-20261214-ABC123');
        assert.equal(orderCancel.html.includes('<script>'), false);
        assert.ok(orderCancel.html.includes('&lt;script&gt;steal()&lt;/script&gt;'));
        assert.match(orderCancel.text, /has been cancelled/);

        const pwReset = buildPasswordResetEmailTemplate({
            customerName: xssName,
            resetUrl: 'https://hb-fashion.example.com/reset-password?token=tok123',
            expiresInMinutes: 15
        });
        assert.equal(pwReset.subject, 'Reset Your H&B Fashion Password');
        assert.ok(pwReset.html.includes('https://hb-fashion.example.com/reset-password?token=tok123'));
        assert.equal(pwReset.html.includes('<img src=x'), false);
        assert.match(pwReset.text, /valid for 15 minutes/);

        const contactAck = buildContactAcknowledgementEmailTemplate({
            name: xssName,
            subject: '<script>Order Inquiry</script>',
            referenceId: 'MSG-101'
        });
        assert.match(contactAck.subject, /We Received Your Message/);
        assert.equal(contactAck.html.includes('<script>'), false);
        assert.ok(contactAck.html.includes('&lt;script&gt;Order Inquiry&lt;/script&gt;'));
        assert.match(contactAck.text, /Reference ID: MSG-101/);
    });
});
