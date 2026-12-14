import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    createSavedAddress,
    deleteSavedAddress,
    fetchSavedAddresses,
    setDefaultSavedAddress,
    updateSavedAddress
} from '../src/utils/addressApi.js';
import {
    getDefaultOrFirstAddress,
    mapAddressToFormData,
    mapSavedAddressToCheckoutForm,
    validateAddressForm
} from '../src/utils/addressHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');
const originalFetch = globalThis.fetch;

describe('addressApi client helpers', () => {
    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it('rejects missing auth token or empty address ID before calling fetch', async () => {
        let called = false;
        globalThis.fetch = async () => {
            called = true;
            return new Response('{}', { status: 200 });
        };

        await assert.rejects(() => fetchSavedAddresses(''), { status: 401 });
        await assert.rejects(() => createSavedAddress('', {}), { status: 401 });
        await assert.rejects(() => updateSavedAddress('jwt', '   ', {}), { status: 400 });
        await assert.rejects(() => deleteSavedAddress('jwt', ''), { status: 400 });
        await assert.rejects(() => setDefaultSavedAddress('jwt', '  '), { status: 400 });
        assert.equal(called, false);
    });

    it('calls GET, POST, PATCH, DELETE, and PATCH /default on /api/addresses with Bearer token', async () => {
        const calls = [];
        globalThis.fetch = async (url, init) => {
            calls.push({ url: String(url), method: init.method, headers: init.headers });
            return new Response(
                JSON.stringify({
                    success: true,
                    addresses: [{ id: 'addr-1', fullName: 'Aarav', isDefault: true }]
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };

        await fetchSavedAddresses('tok');
        await createSavedAddress('tok', { fullName: 'Aarav' });
        await updateSavedAddress('tok', 'addr-1', { landmark: 'Park' });
        await setDefaultSavedAddress('tok', 'addr-1');
        await deleteSavedAddress('tok', 'addr-1');

        assert.equal(calls.length, 5);
        assert.ok(calls[0].url.endsWith('/api/addresses'));
        assert.equal(calls[0].method, 'GET');
        assert.equal(calls[1].method, 'POST');
        assert.ok(calls[2].url.endsWith('/api/addresses/addr-1'));
        assert.equal(calls[2].method, 'PATCH');
        assert.ok(calls[3].url.endsWith('/api/addresses/addr-1/default'));
        assert.equal(calls[3].method, 'PATCH');
        assert.ok(calls[4].url.endsWith('/api/addresses/addr-1'));
        assert.equal(calls[4].method, 'DELETE');
        assert.equal(calls[0].headers.Authorization, 'Bearer tok');
    });

    it('preserves HTTP error statuses and normalizes network errors', async () => {
        globalThis.fetch = async () =>
            new Response(JSON.stringify({ success: false, message: 'Address limit reached' }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' }
            });

        await assert.rejects(() => createSavedAddress('tok', {}), (err) => {
            assert.equal(err.status, 400);
            assert.equal(err.message, 'Address limit reached');
            return true;
        });

        globalThis.fetch = async () => {
            throw new Error('ECONNREFUSED');
        };

        await assert.rejects(() => fetchSavedAddresses('tok'), {
            message:
                'Unable to connect to the server. Please make sure the backend is running and try again.'
        });
    });
});

describe('addressHelpers validation and Checkout selection mapping', () => {
    it('validates saved address fields and rejects invalid PIN, phone, or state/city', () => {
        assert.equal(validateAddressForm({ fullName: 'A' }).valid, false);
        assert.equal(
            validateAddressForm({
                fullName: 'Aarav Mehta',
                phone: '123',
                addressLine: '42 MG Road',
                state: 'Karnataka',
                city: 'Bengaluru',
                pincode: '560038'
            }).valid,
            false
        );
        assert.equal(
            validateAddressForm({
                fullName: 'Aarav Mehta',
                phone: '9876543210',
                addressLine: '42 MG Road',
                state: 'Karnataka',
                city: 'Lucknow',
                pincode: '560038'
            }).valid,
            false
        );
        assert.equal(
            validateAddressForm({
                fullName: 'Aarav Mehta',
                phone: '9876543210',
                addressLine: '42 MG Road',
                state: 'Karnataka',
                city: 'Bengaluru',
                pincode: '012345'
            }).valid,
            false
        );

        const validRes = validateAddressForm({
            fullName: '  Aarav Mehta  ',
            phone: '  9876543210  ',
            addressLine: '  42 MG Road, Indiranagar  ',
            landmark: '  Near Metro  ',
            state: 'Karnataka',
            city: 'Bengaluru',
            pincode: '560038',
            addressType: 'Work',
            isDefault: true
        });
        assert.equal(validRes.valid, true);
        assert.deepEqual(validRes.payload, {
            fullName: 'Aarav Mehta',
            phone: '9876543210',
            addressLine: '42 MG Road, Indiranagar',
            landmark: 'Near Metro',
            state: 'Karnataka',
            city: 'Bengaluru',
            pincode: '560038',
            addressType: 'Work',
            isDefault: true
        });
    });

    it('maps saved and default addresses into Checkout form fields and supports new-address reset', () => {
        const addr1 = {
            id: 'a1',
            fullName: 'Aarav Home',
            phone: '9876543210',
            addressLine: '42 MG Road',
            landmark: 'Near Park',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560038',
            addressType: 'Home',
            isDefault: false
        };
        const addr2 = {
            id: 'a2',
            fullName: 'Aarav Work',
            phone: '9123456789',
            addressLine: '18 Hazratganj',
            landmark: '',
            city: 'Lucknow',
            state: 'Uttar Pradesh',
            pincode: '226001',
            addressType: 'Work',
            isDefault: true
        };

        assert.equal(getDefaultOrFirstAddress([]), null);
        assert.equal(getDefaultOrFirstAddress([addr1, addr2]).id, 'a2');
        assert.equal(getDefaultOrFirstAddress([addr1]).id, 'a1');

        const user = { name: 'Account User', email: 'aarav@example.com', phone: '9000000000' };
        assert.deepEqual(mapSavedAddressToCheckoutForm(addr1, user), {
            name: 'Aarav Home',
            email: 'aarav@example.com',
            phone: '9876543210',
            address: '42 MG Road, Near Park',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincode: '560038'
        });

        // Selecting "Use a New Address" clears address fields while keeping user contact
        assert.deepEqual(mapSavedAddressToCheckoutForm(null, user), {
            name: 'Account User',
            email: 'aarav@example.com',
            phone: '9000000000',
            address: '',
            city: '',
            state: '',
            pincode: ''
        });

        assert.equal(mapAddressToFormData(addr2).addressType, 'Work');
    });

    it('integrates accessible Saved Addresses UI in Profile.jsx and Checkout.jsx without blocking alerts', () => {
        const profileSource = fs.readFileSync(path.join(srcDir, 'Pages/PROFILE/Profile.jsx'), 'utf8');
        const checkoutSource = fs.readFileSync(path.join(srcDir, 'Pages/CHECKOUT/Checkout.jsx'), 'utf8');

        assert.doesNotMatch(profileSource, /\balert\s*\(/);
        assert.doesNotMatch(profileSource, /\bconfirm\s*\(/);
        assert.match(profileSource, /id="address-full-name"/);
        assert.match(profileSource, /id="address-phone"/);
        assert.match(profileSource, /id="address-line"/);
        assert.match(profileSource, /id="address-pincode"/);
        assert.match(profileSource, /submittingAddressRef\.current/);

        assert.match(checkoutSource, /fetchSavedAddresses/);
        assert.match(checkoutSource, /Use a New Address/);
        assert.doesNotMatch(checkoutSource, /createSavedAddress/);
    });
});
