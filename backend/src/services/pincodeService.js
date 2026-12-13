const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const PINCODE_API_BASE_URL = 'https://api.postalpincode.in/pincode';
const DEFAULT_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

const pincodeCache = new Map();

const CITY_DISTRICT_ALIASES = new Map([
    ['bengaluru', ['bangalore', 'bangalore urban', 'bangalore rural']],
    ['bangalore urban', ['bangalore', 'bengaluru']],
    ['bangalore rural', ['bangalore', 'bengaluru']],
    ['mumbai', ['mumbai city', 'mumbai suburban']],
    ['mumbai city', ['mumbai']],
    ['mumbai suburban', ['mumbai']],
    ['raigad', ['raigarh mh', 'raigarh']],
    ['gurugram', ['gurgaon']],
    ['gurgaon', ['gurugram']],
    ['prayagraj', ['allahabad']],
    ['allahabad', ['prayagraj']],
    ['varanasi', ['banaras', 'benares']],
    ['thiruvananthapuram', ['trivandrum']],
    ['kochi', ['cochin', 'ernakulam']],
    ['ernakulam', ['kochi']],
    ['mysuru', ['mysore']],
    ['vadodara', ['baroda']],
    ['visakhapatnam', ['vizag']],
    ['puducherry', ['pondicherry']],
    ['delhi', ['central delhi', 'east delhi', 'new delhi', 'north delhi', 'north east delhi', 'north west delhi', 'shahdara', 'south delhi', 'south east delhi', 'south west delhi', 'west delhi']],
    ['chhatrapati sambhajinagar', ['aurangabad']],
    ['dharashiv', ['osmanabad']],
    ['narmadapuram', ['hoshangabad']],
    ['ayodhya', ['faizabad']],
    ['kalaburagi', ['gulbarga']],
    ['belagavi', ['belgaum']],
    ['ballari', ['bellary']],
    ['shivamogga', ['shimoga']],
    ['tumakuru', ['tumkur']],
    ['vijayapura', ['bijapur']],
    ['mangaluru', ['mangalore']],
    ['hubballi', ['hubli', 'dharwad']],
    ['dharwad', ['hubli', 'hubballi']]
]);

const STATE_ALIASES = new Map([
    ['delhi', ['nct of delhi', 'national capital territory of delhi']],
    ['nct of delhi', ['delhi']],
    ['odisha', ['orissa']],
    ['orissa', ['odisha']],
    ['uttarakhand', ['uttaranchal']],
    ['uttaranchal', ['uttarakhand']],
    ['puducherry', ['pondicherry']],
    ['pondicherry', ['puducherry']],
    ['jammu kashmir', ['jammu and kashmir']],
    ['jammu and kashmir', ['jammu kashmir']],
    ['andaman and nicobar islands', ['andaman nicobar islands', 'andaman nicobar', 'andaman and nicobar']],
    ['dadra and nagar haveli and daman and diu', ['dadra nagar haveli daman diu', 'daman and diu', 'dadra and nagar haveli']]
]);

export const clearPincodeCache = () => {
    pincodeCache.clear();
};

const normalizePlaceName = (value) => {
    if (typeof value !== 'string') return '';
    return value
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

const fetchDirectoryRecord = async (pincode, options = {}) => {
    const cached = getCachedDirectoryRecord(pincode);
    if (cached) {
        return { ok: true, record: cached };
    }

    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const fetchImpl = options.fetchImpl || globalThis.fetch;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(`${PINCODE_API_BASE_URL}/${pincode}`, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal
        });

        if (!response.ok) {
            return { ok: false };
        }

        const data = await response.json();
        const apiRecord = Array.isArray(data) ? data[0] : null;

        if (!apiRecord || typeof apiRecord.Status !== 'string') {
            return { ok: false };
        }

        if (
            apiRecord.Status === 'Success' &&
            Array.isArray(apiRecord.PostOffice) &&
            apiRecord.PostOffice.length > 0
        ) {
            const directoryRecord = {
                exists: true,
                postOffices: apiRecord.PostOffice
            };
            setCachedDirectoryRecord(pincode, directoryRecord);
            return { ok: true, record: directoryRecord };
        }

        if (apiRecord.Status === 'Error') {
            const directoryRecord = {
                exists: false,
                postOffices: []
            };
            setCachedDirectoryRecord(pincode, directoryRecord);
            return { ok: true, record: directoryRecord };
        }

        return { ok: false };
    } catch {
        return { ok: false };
    } finally {
        clearTimeout(timeoutId);
    }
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
