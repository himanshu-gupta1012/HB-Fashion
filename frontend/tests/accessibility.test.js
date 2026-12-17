import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');

const readSrc = (relativePath) => fs.readFileSync(path.join(srcDir, relativePath), 'utf8');

const collectFiles = (dir, extensions) => {
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectFiles(fullPath, extensions));
        } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
            results.push(fullPath);
        }
    }
    return results;
};

describe('Frontend Accessibility Improvements', () => {
    it('provides a single main landmark in App.jsx and a skip-to-content link without nested main tags', () => {
        const appSource = readSrc('App.jsx');
        assert.match(appSource, /<a\s+href="#main-content"\s+className="skip-to-content">/);
        assert.match(appSource, /<main\s+id="main-content"\s+tabIndex=\{-1\}>/);
        assert.match(appSource, /<\/main>/);

        const jsxFiles = collectFiles(srcDir, ['.jsx']);
        const filesWithMain = jsxFiles
            .filter((filePath) => /<main[\s>]/i.test(fs.readFileSync(filePath, 'utf8')))
            .map((filePath) => path.relative(srcDir, filePath));

        assert.deepEqual(filesWithMain, ['App.jsx']);
    });

    it('uses semantic button and Link elements with aria-labels in Header.jsx', () => {
        const headerSource = readSrc('Components/Header.jsx');

        // Profile trigger and cart navigation must not use clickable icons or divs
        assert.doesNotMatch(headerSource, /<FiUser[^>]*onClick=/);
        assert.doesNotMatch(headerSource, /<div\s+className="cart-icon"/);

        assert.match(headerSource, /<button[\s\S]*?className=\{`header-icon-btn profile-trigger/);
        assert.match(headerSource, /aria-expanded=\{showProfile\}/);
        assert.match(headerSource, /aria-controls="header-profile-dropdown"/);
        assert.match(headerSource, /<Link[\s\S]*?to="\/cart"[\s\S]*?aria-label=\{`Shopping bag/);
    });

    it('uses semantic article, Link, and button elements without nested interactive elements in Productcard.jsx', () => {
        const cardSource = readSrc('Components/Productcard.jsx');

        assert.doesNotMatch(cardSource, /<div\s+className="product-card"/);
        assert.match(cardSource, /<article\s+className="product-card">/);
        assert.match(cardSource, /<Link\s+to=\{productUrl\}\s+className="product-title-link">/);
        assert.match(cardSource, /className=\{`product-wishlist-btn/);
        assert.match(cardSource, /aria-pressed=\{wishlisted\}/);
        assert.match(cardSource, /aria-label=\{\s*isOutOfStock/);
    });

    it('adds meaningful aria-labels to sort select controls on Men.jsx and Shoes.jsx', () => {
        const menSource = readSrc('Pages/MEN/Men.jsx');
        const shoesSource = readSrc('Pages/SHOES/Shoes.jsx');

        assert.match(menSource, /<select[\s\S]*?aria-label="Sort men's products"/);
        assert.match(shoesSource, /<select[\s\S]*?aria-label="Sort shoes products"/);
    });

    it('associates every input/textarea in Login, Signup, and Checkout with unique IDs and matching labels', () => {
        const forms = [
            {
                file: 'Pages/LOGIN/Login.jsx',
                expectedIds: ['login-email', 'login-password']
            },
            {
                file: 'Pages/SIGNUP/Signup.jsx',
                expectedIds: [
                    'signup-name',
                    'signup-email',
                    'signup-phone',
                    'signup-password',
                    'signup-confirm-password'
                ]
            },
            {
                file: 'Pages/CHECKOUT/Checkout.jsx',
                expectedIds: [
                    'checkout-name',
                    'checkout-email',
                    'checkout-phone',
                    'checkout-address',
                    'checkout-state',
                    'checkout-city',
                    'checkout-pincode'
                ]
            }
        ];

        for (const form of forms) {
            const source = readSrc(form.file);
            const idMatches = [...source.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
            assert.equal(
                new Set(idMatches).size,
                idMatches.length,
                `Duplicate id attributes found in ${form.file}`
            );

            for (const expectedId of form.expectedIds) {
                assert.ok(
                    idMatches.includes(expectedId),
                    `Missing id="${expectedId}" in ${form.file}`
                );

                // CustomSelect controls use ariaLabel instead of <label htmlFor>
                if (expectedId !== 'checkout-state' && expectedId !== 'checkout-city') {
                    assert.match(
                        source,
                        new RegExp(`<label\\s+htmlFor="${expectedId}"`),
                        `Missing <label htmlFor="${expectedId}"> in ${form.file}`
                    );
                }
            }
        }
    });

    it('defines focus-visible, skip-to-content, sr-only, and prefers-reduced-motion styles', () => {
        const indexCss = readSrc('index.css');
        const animationsCss = readSrc('styles/animations.css');

        assert.match(indexCss, /\.sr-only\s*\{/);
        assert.match(indexCss, /\.skip-to-content\s*\{/);
        assert.match(indexCss, /:focus-visible\s*\{/);
        assert.match(animationsCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    });

    it('keeps fixed Header above cart, product cards, dropdowns, and mobile bottom nav in z-index hierarchy', () => {
        const headerCss = readSrc('Components/Header.css');
        const cartCss = readSrc('Pages/CART/Cart.css');
        const customSelectCss = readSrc('Components/CustomSelect.css');
        const mobileNavCss = readSrc('Components/MobileBottomNav.css');
        const indexCss = readSrc('index.css');

        const extractZ = (css, selectorPattern) => {
            const match = css.match(new RegExp(`${selectorPattern}[\\s\\S]*?z-index:\\s*(\\d+);`));
            return match ? Number(match[1]) : null;
        };

        const headerZ = extractZ(headerCss, '\\.header');
        const profileDropdownZ = extractZ(headerCss, '\\.profile-dropdown');
        const cartPageZ = extractZ(cartCss, '\\.cart-page');
        const cartSummaryZ = extractZ(cartCss, '\\.cart-summary-card');
        const customSelectZ = extractZ(customSelectCss, '\\.custom-select-menu');
        const mobileNavZ = extractZ(mobileNavCss, '\\.mobile-bottom-nav');
        const skipLinkZ = extractZ(indexCss, '\\.skip-to-content');

        assert.ok(headerZ !== null && headerZ > cartPageZ);
        assert.ok(headerZ > cartSummaryZ);
        assert.ok(headerZ > customSelectZ);
        assert.ok(headerZ > mobileNavZ);
        assert.ok(profileDropdownZ >= headerZ);
        assert.ok(skipLinkZ > headerZ);
    });
});
