const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '`': '&#96;'
};

/**
 * Escapes user-controlled values before interpolation into HTML email markup.
 */
export const escapeHtml = (value) => {
    if (value === undefined || value === null) {
        return '';
    }

    return String(value).replace(/[&<>"'`]/g, (char) => HTML_ESCAPE_MAP[char]);
};

/**
 * Normalizes user-controlled strings for plain-text email alternatives.
 */
const normalizeText = (value, fallback = '') => {
    if (value === undefined || value === null) {
        return fallback;
    }

    const trimmed = String(value).replace(/[\r\n]+/g, ' ').trim();
    return trimmed || fallback;
};

/**
 * Restricts email CTA links to safe http/https URLs.
 */
export const sanitizeEmailUrl = (rawUrl, fallback = '#') => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
        return fallback;
    }

    try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString();
        }
        return fallback;
    } catch {
        return fallback;
    }
};

const formatCurrencyInr = (amount) => {
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric < 0) {
        return '₹0';
    }
    return `₹${numeric.toLocaleString('en-IN')}`;
};

const wrapEmailHtmlLayout = ({ title, preheader, bodyHtml }) => `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8f9fb;font-family:Arial,Helvetica,sans-serif;color:#222222;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f8f9fb;padding:24px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#ffffff;border:1px solid #ece8e1;border-radius:12px;overflow:hidden;">
                    <tr>
                        <td style="background-color:#222222;padding:22px 28px;text-align:center;">
                            <span style="display:block;font-size:11px;letter-spacing:2.5px;color:#c9a77c;font-weight:700;text-transform:uppercase;">H&amp;B FASHION</span>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:28px;">
                            ${bodyHtml}
                        </td>
                    </tr>
                    <tr>
                        <td style="background-color:#faf9f7;border-top:1px solid #efeae2;padding:18px 28px;text-align:center;font-size:12px;color:#6b655e;line-height:1.5;">
                            &copy; ${new Date().getFullYear()} H&amp;B Fashion. All rights reserved.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;

/**
 * Builds the welcome email template (HTML + plain-text).
 */
export const buildWelcomeEmailTemplate = ({
    name = 'Valued Customer',
    storeUrl = 'http://localhost:5173'
} = {}) => {
    const safeNameText = normalizeText(name, 'Valued Customer');
    const safeUrl = sanitizeEmailUrl(storeUrl, 'http://localhost:5173');
    const subject = 'Welcome to H&B Fashion';

    const text = [
        `Hi ${safeNameText},`,
        '',
        'Welcome to H&B Fashion! Your account is ready.',
        `Explore our latest collections: ${safeUrl}`,
        '',
        'Thank you for choosing H&B Fashion.'
    ].join('\n');

    const html = wrapEmailHtmlLayout({
        title: subject,
        preheader: 'Welcome to H&B Fashion — your account is ready.',
        bodyHtml: `
            <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#222222;">Welcome, ${escapeHtml(safeNameText)}</h1>
            <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4a433b;">
                Thank you for joining H&amp;B Fashion. Your account has been created and you can now browse our curated apparel, footwear, and accessories.
            </p>
            <p style="margin:24px 0;">
                <a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 22px;background-color:#222222;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:700;">Explore Collections</a>
            </p>
        `
    });

    return { subject, text, html };
};

/**
 * Builds the order confirmation email template (HTML + plain-text).
 */
export const buildOrderConfirmationEmailTemplate = ({
    customerName = 'Customer',
    orderNumber = 'HB-ORDER',
    items = [],
    totalAmount = 0,
    shippingAddress = {},
    paymentMethod = 'COD'
} = {}) => {
    const safeCustomerText = normalizeText(customerName, 'Customer');
    const safeOrderNumberText = normalizeText(orderNumber, 'HB-ORDER');
    const safePaymentText = normalizeText(paymentMethod, 'COD');
    const formattedTotal = formatCurrencyInr(totalAmount);
    const normalizedItems = Array.isArray(items) ? items : [];

    const itemLinesText = normalizedItems.length
        ? normalizedItems
              .map((item) => {
                  const itemName = normalizeText(item?.name, 'Item');
                  const qty = Number(item?.quantity) > 0 ? Math.floor(Number(item.quantity)) : 1;
                  const sizePart = item?.selectedSize ? ` (Size: ${normalizeText(item.selectedSize)})` : '';
                  const lineTotal = formatCurrencyInr(item?.lineTotal ?? item?.unitPrice ?? 0);
                  return `- ${itemName}${sizePart} x${qty}: ${lineTotal}`;
              })
              .join('\n')
        : '- Order items confirmed';

    const itemRowsHtml = normalizedItems.length
        ? normalizedItems
              .map((item) => {
                  const itemName = escapeHtml(normalizeText(item?.name, 'Item'));
                  const qty = Number(item?.quantity) > 0 ? Math.floor(Number(item.quantity)) : 1;
                  const sizeLabel = item?.selectedSize
                      ? ` <span style="color:#6b655e;">(Size: ${escapeHtml(normalizeText(item.selectedSize))})</span>`
                      : '';
                  const lineTotal = escapeHtml(
                      formatCurrencyInr(item?.lineTotal ?? item?.unitPrice ?? 0)
                  );
                  return `<tr>
                      <td style="padding:8px 0;border-bottom:1px solid #efeae2;font-size:14px;color:#222222;">${itemName}${sizeLabel} &times; ${qty}</td>
                      <td align="right" style="padding:8px 0;border-bottom:1px solid #efeae2;font-size:14px;font-weight:600;color:#222222;">${lineTotal}</td>
                  </tr>`;
              })
              .join('')
        : `<tr><td colspan="2" style="padding:8px 0;font-size:14px;color:#6b655e;">Order items confirmed.</td></tr>`;

    const cityStatePin = [
        normalizeText(shippingAddress?.city),
        normalizeText(shippingAddress?.state),
        normalizeText(shippingAddress?.pincode)
    ]
        .filter(Boolean)
        .join(', ');
    const addressLine = normalizeText(shippingAddress?.address);
    const shippingSummary = [addressLine, cityStatePin].filter(Boolean).join(' — ');

    const subject = `Order Confirmed: ${safeOrderNumberText}`;
    const text = [
        `Hi ${safeCustomerText},`,
        '',
        `Thank you for your order with H&B Fashion!`,
        `Order Number: ${safeOrderNumberText}`,
        `Payment Method: ${safePaymentText}`,
        `Total Amount: ${formattedTotal}`,
        '',
        'Items:',
        itemLinesText,
        ...(shippingSummary ? ['', `Shipping To: ${shippingSummary}`] : []),
        '',
        'We will notify you when your order ships.'
    ].join('\n');

    const html = wrapEmailHtmlLayout({
        title: subject,
        preheader: `Your H&B Fashion order ${safeOrderNumberText} is confirmed.`,
        bodyHtml: `
            <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#222222;">Order Confirmed</h1>
            <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#4a433b;">
                Hi ${escapeHtml(safeCustomerText)}, thank you for shopping with H&amp;B Fashion. Your order <strong>${escapeHtml(safeOrderNumberText)}</strong> has been placed.
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:16px 0;border-collapse:collapse;">
                ${itemRowsHtml}
                <tr>
                    <td style="padding:12px 0 0;font-size:15px;font-weight:700;color:#222222;">Total (${escapeHtml(safePaymentText)})</td>
                    <td align="right" style="padding:12px 0 0;font-size:16px;font-weight:700;color:#9c7542;">${escapeHtml(formattedTotal)}</td>
                </tr>
            </table>
            ${
                shippingSummary
                    ? `<p style="margin:16px 0 0;padding:12px 14px;background-color:#faf9f7;border:1px solid #efeae2;border-radius:8px;font-size:13.5px;line-height:1.5;color:#4a433b;"><strong>Shipping Address:</strong><br />${escapeHtml(shippingSummary)}</p>`
                    : ''
            }
        `
    });

    return { subject, text, html };
};

/**
 * Builds the order cancellation email template (HTML + plain-text).
 */
export const buildOrderCancellationEmailTemplate = ({
    customerName = 'Customer',
    orderNumber = 'HB-ORDER',
    totalAmount = 0,
    refundNote = ''
} = {}) => {
    const safeCustomerText = normalizeText(customerName, 'Customer');
    const safeOrderNumberText = normalizeText(orderNumber, 'HB-ORDER');
    const formattedTotal = formatCurrencyInr(totalAmount);
    const safeNoteText = normalizeText(
        refundNote,
        'No payment was collected for Cash on Delivery, or any eligible refund will be processed according to your payment method.'
    );

    const subject = `Order Cancelled: ${safeOrderNumberText}`;
    const text = [
        `Hi ${safeCustomerText},`,
        '',
        `Your H&B Fashion order ${safeOrderNumberText} (Total: ${formattedTotal}) has been cancelled.`,
        safeNoteText,
        '',
        'If you have questions, reply to our support team via the Contact page.'
    ].join('\n');

    const html = wrapEmailHtmlLayout({
        title: subject,
        preheader: `Your H&B Fashion order ${safeOrderNumberText} has been cancelled.`,
        bodyHtml: `
            <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#222222;">Order Cancelled</h1>
            <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4a433b;">
                Hi ${escapeHtml(safeCustomerText)}, your order <strong>${escapeHtml(safeOrderNumberText)}</strong> (${escapeHtml(formattedTotal)}) has been cancelled as requested.
            </p>
            <p style="margin:0;padding:12px 14px;background-color:#faf9f7;border:1px solid #efeae2;border-radius:8px;font-size:13.5px;line-height:1.5;color:#4a433b;">
                ${escapeHtml(safeNoteText)}
            </p>
        `
    });

    return { subject, text, html };
};

/**
 * Builds the password reset email template (HTML + plain-text).
 */
export const buildPasswordResetEmailTemplate = ({
    customerName = 'Customer',
    resetUrl = '',
    expiresInMinutes = 15
} = {}) => {
    const safeCustomerText = normalizeText(customerName, 'Customer');
    const safeResetUrl = sanitizeEmailUrl(resetUrl, '#');
    const ttlMinutes =
        Number.isFinite(Number(expiresInMinutes)) && Number(expiresInMinutes) > 0
            ? Math.floor(Number(expiresInMinutes))
            : 15;

    const subject = 'Reset Your H&B Fashion Password';
    const text = [
        `Hi ${safeCustomerText},`,
        '',
        'We received a request to reset your H&B Fashion account password.',
        `Reset link (valid for ${ttlMinutes} minutes): ${safeResetUrl}`,
        '',
        'If you did not request this, you can safely ignore this email.'
    ].join('\n');

    const html = wrapEmailHtmlLayout({
        title: subject,
        preheader: `Password reset instructions (valid for ${ttlMinutes} minutes).`,
        bodyHtml: `
            <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#222222;">Reset Your Password</h1>
            <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4a433b;">
                Hi ${escapeHtml(safeCustomerText)}, we received a request to reset the password for your H&amp;B Fashion account.
            </p>
            <p style="margin:22px 0;">
                <a href="${escapeHtml(safeResetUrl)}" style="display:inline-block;padding:12px 22px;background-color:#222222;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:700;">Reset Password</a>
            </p>
            <p style="margin:0;font-size:13px;line-height:1.5;color:#6b655e;">
                This link expires in ${ttlMinutes} minutes. If you did not request a password reset, please ignore this email.
            </p>
        `
    });

    return { subject, text, html };
};

/**
 * Builds the contact form acknowledgement email template (HTML + plain-text).
 */
export const buildContactAcknowledgementEmailTemplate = ({
    name = 'Customer',
    subject: inquirySubject = 'Your Inquiry',
    referenceId = ''
} = {}) => {
    const safeNameText = normalizeText(name, 'Customer');
    const safeInquirySubject = normalizeText(inquirySubject, 'Your Inquiry');
    const safeReferenceText = normalizeText(referenceId);

    const subject = `We Received Your Message: ${safeInquirySubject}`;
    const text = [
        `Hi ${safeNameText},`,
        '',
        `Thank you for contacting H&B Fashion regarding "${safeInquirySubject}".`,
        ...(safeReferenceText ? [`Reference ID: ${safeReferenceText}`] : []),
        'Our support team has received your message and will respond shortly.'
    ].join('\n');

    const html = wrapEmailHtmlLayout({
        title: subject,
        preheader: 'Thank you for contacting H&B Fashion.',
        bodyHtml: `
            <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#222222;">Message Received</h1>
            <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4a433b;">
                Hi ${escapeHtml(safeNameText)}, thank you for reaching out to H&amp;B Fashion about <strong>${escapeHtml(safeInquirySubject)}</strong>.
            </p>
            ${
                safeReferenceText
                    ? `<p style="margin:0 0 14px;font-size:13.5px;color:#6b655e;">Reference ID: <strong>${escapeHtml(safeReferenceText)}</strong></p>`
                    : ''
            }
            <p style="margin:0;font-size:14.5px;line-height:1.6;color:#4a433b;">
                Our team has received your inquiry and will reply as soon as possible.
            </p>
        `
    });

    return { subject, text, html };
};
