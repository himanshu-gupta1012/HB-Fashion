import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clearPincodeCache, verifyIndianPincode } from '../src/services/pincodeService.js';

const originalFetch = globalThis.fetch;

describe('PIN Code Verification Service (pincodeService)', () => {
    beforeEach(() => {
        clearPincodeCache();
        globalThis.fetch = originalFetch;
    });

    afterEach(() => {
        clearPincodeCache();
        globalThis.fetch = originalFetch;
    });

    it('rejects malformed PIN codes with 400 before making network calls', async () => {
        let fetchCalled = false;
        const fetchImpl = async () => {
            fetchCalled = true;
            return new Response('{}', { status: 200 });
        };

        for (const badPin of ['', '012345', '12345', '1234567', '56003A', null, 560038]) {
            const result = await verifyIndianPincode(badPin, { fetchImpl });
            assert.equal(result.valid, false);
            assert.equal(result.status, 400);
            assert.match(result.message, /6-digit Indian PIN code/i);
        }

        assert.equal(fetchCalled, false);
    });

    it('validates official India Pincode API responses including district and state aliases', async () => {
        const fixtures = {
            '560038': {
                state: 'KARNATAKA',
                district: 'BENGALURU URBAN',
                offices: [{ stateName: 'KARNATAKA', districtName: 'BENGALURU URBAN' }]
            },
            '380001': {
                state: 'GUJARAT',
                district: 'AHMADABAD',
                offices: [{ stateName: 'GUJARAT', districtName: 'AHMADABAD' }]
            },
            '570001': {
                state: 'KARNATAKA',
                district: 'MYSURU',
                offices: [{ stateName: 'KARNATAKA', districtName: 'MYSURU' }]
            },
            '396210': {
                state: 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
                district: 'DAMAN',
                offices: [
                    {
                        stateName: 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
                        districtName: 'DAMAN'
                    }
                ]
            },
            '673310': {
                state: 'PUDUCHERRY',
                district: 'MAHE',
                offices: [{ stateName: 'PUDUCHERRY', districtName: 'MAHE' }]
            }
        };

        const fetchImpl = async (url) => {
            const pin = String(url).split('/').pop().replace(/\.json$/i, '');
            const body = fixtures[pin];
            if (!body) {
                return new Response('Not Found', { status: 404 });
            }
            return new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
            });
        };

        const cases = [
            { pin: '560038', city: 'Bengaluru', state: 'Karnataka' },
            { pin: '380001', city: 'Ahmedabad', state: 'Gujarat' },
            { pin: '570001', city: 'Mysore', state: 'Karnataka' },
            { pin: '396210', city: 'Daman', state: 'Dadra and Nagar Haveli and Daman and Diu' },
            { pin: '673310', city: 'Mahé', state: 'Puducherry' }
        ];

        for (const testCase of cases) {
            const res = await verifyIndianPincode(testCase.pin, {
                city: testCase.city,
                state: testCase.state,
                fetchImpl
            });
            assert.deepEqual(res, { valid: true, pincode: testCase.pin });
        }
    });

    it('rejects non-existent PIN codes (404) and city/state mismatches with 400', async () => {
        const fetchImpl = async (url) => {
            const pin = String(url).split('/').pop().replace(/\.json$/i, '');
            if (pin === '226001') {
                return new Response(
                    JSON.stringify({
                        state: 'UTTAR PRADESH',
                        district: 'LUCKNOW',
                        offices: [{ stateName: 'UTTAR PRADESH', districtName: 'LUCKNOW' }]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }
            return new Response('Not Found', { status: 404 });
        };

        const missingPinRes = await verifyIndianPincode('999999', {
            city: 'Lucknow',
            state: 'Uttar Pradesh',
            fetchImpl
        });
        assert.equal(missingPinRes.valid, false);
        assert.equal(missingPinRes.status, 400);
        assert.match(missingPinRes.message, /does not exist/i);

        const wrongStateRes = await verifyIndianPincode('226001', {
            city: 'Lucknow',
            state: 'Delhi',
            fetchImpl
        });
        assert.equal(wrongStateRes.valid, false);
        assert.equal(wrongStateRes.status, 400);
        assert.match(wrongStateRes.message, /state/i);

        const wrongCityRes = await verifyIndianPincode('226001', {
            city: 'Kanpur Nagar',
            state: 'Uttar Pradesh',
            fetchImpl
        });
        assert.equal(wrongCityRes.valid, false);
        assert.equal(wrongCityRes.status, 400);
        assert.match(wrongCityRes.message, /city/i);
    });

    it('falls back to secondary HTTPS CDN mirror when primary endpoint fails', async () => {
        const requestedUrls = [];
        globalThis.fetch = async (url) => {
            const urlStr = String(url);
            requestedUrls.push(urlStr);

            if (urlStr.startsWith('https://aniket-thapa.github.io/')) {
                return new Response('Bad Gateway', { status: 502 });
            }

            if (urlStr.startsWith('https://cdn.jsdelivr.net/')) {
                return new Response(
                    JSON.stringify({
                        state: 'KARNATAKA',
                        district: 'BENGALURU URBAN',
                        offices: [{ stateName: 'KARNATAKA', districtName: 'BENGALURU URBAN' }]
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                );
            }

            return new Response('Not Found', { status: 404 });
        };

        const res = await verifyIndianPincode('560038', {
            city: 'Bengaluru',
            state: 'Karnataka'
        });

        assert.deepEqual(res, { valid: true, pincode: '560038' });
        assert.equal(requestedUrls.length, 2);
        assert.match(requestedUrls[0], /^https:\/\/aniket-thapa\.github\.io\//);
        assert.match(requestedUrls[1], /^https:\/\/cdn\.jsdelivr\.net\//);

        // Cached result must not re-fetch
        const cachedRes = await verifyIndianPincode('560038', {
            city: 'Bengaluru',
            state: 'Karnataka'
        });
        assert.deepEqual(cachedRes, { valid: true, pincode: '560038' });
        assert.equal(requestedUrls.length, 2);
    });

    it('fails closed with 503 on network failure, malformed JSON, and timeouts', async () => {
        const networkErrorRes = await verifyIndianPincode('560038', {
            fetchImpl: async () => {
                throw new Error('CERT_HAS_EXPIRED');
            }
        });
        assert.equal(networkErrorRes.valid, false);
        assert.equal(networkErrorRes.status, 503);

        const malformedJsonRes = await verifyIndianPincode('560038', {
            fetchImpl: async () =>
                new Response(JSON.stringify({ unexpected: true }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' }
                })
        });
        assert.equal(malformedJsonRes.valid, false);
        assert.equal(malformedJsonRes.status, 503);

        const timeoutRes = await verifyIndianPincode('560038', {
            timeoutMs: 15,
            fetchImpl: (_url, init) =>
                new Promise((_, reject) => {
                    init.signal.addEventListener('abort', () => {
                        const err = new Error('The operation was aborted');
                        err.name = 'AbortError';
                        reject(err);
                    });
                })
        });
        assert.equal(timeoutRes.valid, false);
        assert.equal(timeoutRes.status, 503);
    });
});
