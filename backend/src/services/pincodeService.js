const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const PRIMARY_PINCODE_API_BASE_URL = 'https://aniket-thapa.github.io/india-pincode-api/pincodes';
const FALLBACK_PINCODE_API_BASE_URL =
    'https://cdn.jsdelivr.net/gh/aniket-thapa/india-pincode-api@main/pincodes';
const DEFAULT_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

const pincodeCache = new Map();

const buildSymmetricAliasMap = (groups) => {
    const map = new Map();
    for (const group of groups) {
        const cleanGroup = [...new Set(group.filter(Boolean))];
        for (const term of cleanGroup) {
            const existing = map.get(term) || new Set();
            for (const peer of cleanGroup) {
                if (peer !== term) {
                    existing.add(peer);
                }
            }
            map.set(term, existing);
        }
    }

    const finalized = new Map();
    for (const [key, peers] of map.entries()) {
        finalized.set(key, [...peers]);
    }
    return finalized;
};

const CITY_DISTRICT_ALIASES = buildSymmetricAliasMap([
    ['bengaluru', 'bangalore', 'bangalore urban', 'bangalore rural', 'bengaluru urban', 'bengaluru rural'],
    ['mumbai', 'mumbai city', 'mumbai suburban'],
    ['raigad', 'raigarh mh', 'raigarh'],
    ['gurugram', 'gurgaon'],
    ['prayagraj', 'allahabad'],
    ['varanasi', 'banaras', 'benares'],
    ['thiruvananthapuram', 'trivandrum'],
    ['kochi', 'cochin', 'ernakulam'],
    ['mysuru', 'mysore'],
    ['vadodara', 'baroda'],
    ['visakhapatnam', 'vizag'],
    ['puducherry', 'pondicherry'],
    [
        'delhi',
        'central delhi',
        'east delhi',
        'new delhi',
        'north delhi',
        'north east delhi',
        'north west delhi',
        'shahdara',
        'south delhi',
        'south east delhi',
        'south west delhi',
        'west delhi'
    ],
    ['chhatrapati sambhajinagar', 'aurangabad'],
    ['dharashiv', 'osmanabad'],
    ['narmadapuram', 'hoshangabad'],
    ['ayodhya', 'faizabad'],
    ['kalaburagi', 'gulbarga'],
    ['belagavi', 'belgaum'],
    ['ballari', 'bellary'],
    ['shivamogga', 'shimoga'],
    ['tumakuru', 'tumkur'],
    ['vijayapura', 'bijapur'],
    ['mangaluru', 'mangalore'],
    ['hubballi', 'hubli', 'dharwad'],
    ['ahmedabad', 'ahmadabad'],
    ['south andaman', 'south andamans'],
    ['sri potti sriramulu nellore', 'spsr nellore', 'nellore'],
    ['hazaribag', 'hazaribagh'],
    ['bandipore', 'bandipora'],
    ['leh', 'leh ladakh'],
    ['lakshadweep', 'lakshadweep district']
]);

const STATE_ALIASES = buildSymmetricAliasMap([
    ['delhi', 'nct of delhi', 'national capital territory of delhi'],
    ['odisha', 'orissa'],
    ['uttarakhand', 'uttaranchal'],
    ['puducherry', 'pondicherry'],
    ['jammu kashmir', 'jammu and kashmir'],
    ['andaman and nicobar islands', 'andaman nicobar islands', 'andaman nicobar', 'andaman and nicobar'],
    [
        'dadra and nagar haveli and daman and diu',
        'the dadra and nagar haveli and daman and diu',
        'dadra nagar haveli daman diu',
        'daman and diu',
        'dadra and nagar haveli'
    ]
]);

export const clearPincodeCache = () => {
    pincodeCache.clear();
};

const normalizePlaceName = (value) => {
    if (typeof value !== 'string') return '';
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const getNormalizedVariants = (normalizedValue, aliasMap) => {
    if (!normalizedValue) return [];
    const aliases = aliasMap.get(normalizedValue) || [];
    return [normalizedValue, ...aliases];
};

const doesStateMatchPostOffices = (enteredState, postOffices) => {
    const normalizedInput = normalizePlaceName(enteredState);
    if (!normalizedInput) return false;

    const inputVariants = getNormalizedVariants(normalizedInput, STATE_ALIASES);

    return postOffices.some((office) => {
        const officeState = normalizePlaceName(office?.State);
        if (!officeState) return false;

        const officeVariants = getNormalizedVariants(officeState, STATE_ALIASES);
        return inputVariants.some((variant) => officeVariants.includes(variant));
    });
};

const doesCityMatchPostOffices = (enteredCity, postOffices) => {
    const normalizedInput = normalizePlaceName(enteredCity);
    if (!normalizedInput) return false;

    const inputVariants = getNormalizedVariants(normalizedInput, CITY_DISTRICT_ALIASES);

    return postOffices.some((office) => {
        const district = normalizePlaceName(office?.District);
        const block = normalizePlaceName(office?.Block);
        const candidates = [district, block && block !== 'na' ? block : ''].filter(Boolean);

        return candidates.some((candidate) => {
            const candidateVariants = getNormalizedVariants(candidate, CITY_DISTRICT_ALIASES);
            return inputVariants.some((variant) => candidateVariants.includes(variant));
        });
    });
};

const getCachedDirectoryRecord = (pincode) => {
    const entry = pincodeCache.get(pincode);
    if (!entry) return null;

    if (Date.now() > entry.expiresAt) {
        pincodeCache.delete(pincode);
        return null;
    }

    return entry.record;
};

const setCachedDirectoryRecord = (pincode, record) => {
    if (pincodeCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = pincodeCache.keys().next().value;
        if (oldestKey !== undefined) {
            pincodeCache.delete(oldestKey);
        }
    }

    pincodeCache.set(pincode, {
        record,
        expiresAt: Date.now() + CACHE_TTL_MS
    });
};

const resolveApiBaseUrls = (options = {}) => {
    if (typeof options.baseUrl === 'string' && options.baseUrl.trim()) {
        return [options.baseUrl.trim().replace(/\/+$/, '')];
    }

    const envUrl = process.env.PINCODE_API_BASE_URL?.trim();
    if (envUrl) {
        return [envUrl.replace(/\/+$/, '')];
    }

    return [PRIMARY_PINCODE_API_BASE_URL, FALLBACK_PINCODE_API_BASE_URL];
};

const buildPincodeRequestUrl = (baseUrl, pincode) => {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    if (cleanBase.endsWith('/pincode')) {
        return `${cleanBase}/${pincode}`;
    }
    return `${cleanBase}/${pincode}.json`;
};

const normalizeDirectoryPayload = (data) => {
    // Legacy array format: [{ Status, PostOffice: [{ State, District, Block }] }]
    if (Array.isArray(data)) {
        const apiRecord = data[0];
        if (!apiRecord || typeof apiRecord.Status !== 'string') {
            return null;
        }

        if (
            apiRecord.Status === 'Success' &&
            Array.isArray(apiRecord.PostOffice) &&
            apiRecord.PostOffice.length > 0
        ) {
            return {
                exists: true,
                postOffices: apiRecord.PostOffice
            };
        }

        if (apiRecord.Status === 'Error') {
            return {
                exists: false,
                postOffices: []
            };
        }

        return null;
    }

    // Standard India Pincode API object format: { state, district, offices: [...] }
    if (!data || typeof data !== 'object') {
        return null;
    }

    const topState = typeof data.state === 'string' ? data.state.trim() : '';
    const topDistrict = typeof data.district === 'string' ? data.district.trim() : '';
    const offices = Array.isArray(data.offices) ? data.offices : [];

    const normalizedOffices = offices
        .map((office) => {
            const state =
                typeof office?.stateName === 'string' && office.stateName.trim()
                    ? office.stateName.trim()
                    : topState;
            const district =
                typeof office?.districtName === 'string' && office.districtName.trim()
                    ? office.districtName.trim()
                    : topDistrict;

            if (!state && !district) return null;
            return {
                State: state,
                District: district,
                Block: ''
            };
        })
        .filter(Boolean);

    if (normalizedOffices.length === 0 && topState && topDistrict) {
        normalizedOffices.push({
            State: topState,
            District: topDistrict,
            Block: ''
        });
    }

    if (normalizedOffices.length === 0) {
        return null;
    }

    return {
        exists: true,
        postOffices: normalizedOffices
    };
};

const fetchFromSingleEndpoint = async (url, { timeoutMs, fetchImpl }) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(url, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
        });

        if (response.status === 404) {
            return {
                ok: true,
                record: {
                    exists: false,
                    postOffices: []
                }
            };
        }

        if (!response.ok) {
            return { ok: false };
        }

        const data = await response.json();
        const record = normalizeDirectoryPayload(data);
        if (!record) {
            return { ok: false };
        }

        return { ok: true, record };
    } catch {
        return { ok: false };
    } finally {
        clearTimeout(timeoutId);
    }
};

const fetchDirectoryRecord = async (pincode, options = {}) => {
    const cached = getCachedDirectoryRecord(pincode);
    if (cached) {
        return { ok: true, record: cached };
    }

    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const baseUrls = resolveApiBaseUrls(options);

    for (const baseUrl of baseUrls) {
        const requestUrl = buildPincodeRequestUrl(baseUrl, pincode);
        const result = await fetchFromSingleEndpoint(requestUrl, { timeoutMs, fetchImpl });

        if (result.ok) {
            setCachedDirectoryRecord(pincode, result.record);
            return result;
        }
    }

    return { ok: false };
};

/**
 * Verifies that a 6-digit Indian PIN code exists in the India Post directory
 * and matches the selected state and city/district.
 * Fails closed (HTTP 503) on timeout, network failure, or malformed upstream data.
 */
export const verifyIndianPincode = async (rawPincode, options = {}) => {
    const pincode = typeof rawPincode === 'string' ? rawPincode.trim() : '';

    if (!PINCODE_REGEX.test(pincode)) {
        return {
            valid: false,
            status: 400,
            message: 'Please provide a valid 6-digit Indian PIN code (cannot start with 0)'
        };
    }

    const lookup = await fetchDirectoryRecord(pincode, options);
    if (!lookup.ok) {
        return {
            valid: false,
            status: 503,
            message: 'Unable to verify PIN code at the moment. Please try again shortly.'
        };
    }

    if (!lookup.record.exists) {
        return {
            valid: false,
            status: 400,
            message: `PIN code ${pincode} does not exist in the Indian postal directory.`
        };
    }

    const postOffices = lookup.record.postOffices;

    if (typeof options.state === 'string') {
        if (!doesStateMatchPostOffices(options.state, postOffices)) {
            return {
                valid: false,
                status: 400,
                message: `Selected state "${options.state.trim()}" does not match PIN code ${pincode}.`
            };
        }
    }

    if (typeof options.city === 'string') {
        const matchingStateOffices =
            typeof options.state === 'string'
                ? postOffices.filter((office) => doesStateMatchPostOffices(options.state, [office]))
                : postOffices;

        if (!doesCityMatchPostOffices(options.city, matchingStateOffices)) {
            return {
                valid: false,
                status: 400,
                message: `Selected city "${options.city.trim()}" does not match PIN code ${pincode}.`
            };
        }
    }

    return { valid: true, pincode };
};
