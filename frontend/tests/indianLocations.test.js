import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { INDIAN_STATES, getCitiesByState } from '../src/data/indianLocations.js';

describe('Indian State and City dependent dropdown data', () => {
    it('contains all 36 Indian States and Union Territories', () => {
        assert.equal(INDIAN_STATES.length, 36);
        assert.ok(INDIAN_STATES.includes('Uttar Pradesh'));
        assert.ok(INDIAN_STATES.includes('Delhi'));
        assert.ok(INDIAN_STATES.includes('Ladakh'));
        assert.ok(INDIAN_STATES.includes('Andaman and Nicobar Islands'));
    });

    it('returns empty city list when no state is selected and state-scoped cities when selected', () => {
        assert.deepEqual(getCitiesByState(''), []);
        assert.deepEqual(getCitiesByState('Unknown State'), []);

        const upCities = getCitiesByState('Uttar Pradesh');
        assert.ok(upCities.includes('Lucknow'));
        assert.ok(upCities.includes('Azamgarh'));
        assert.ok(!upCities.includes('Mumbai'));

        const mhCities = getCitiesByState('Maharashtra');
        assert.ok(mhCities.includes('Mumbai'));
        assert.ok(!mhCities.includes('Lucknow'));
    });

    it('contains corrected Andhra Pradesh district names without duplicates or malformed entries', () => {
        const apCities = getCitiesByState('Andhra Pradesh');
        assert.ok(apCities.includes('Sri Sathya Sai'));
        assert.ok(apCities.includes('YSR'));
        assert.ok(!apCities.includes('Sri SathyaYSR'));

        for (const stateName of INDIAN_STATES) {
            const cities = getCitiesByState(stateName);
            const normalizedSet = new Set(cities.map((city) => city.trim().toLowerCase()));
            assert.equal(
                normalizedSet.size,
                cities.length,
                `Duplicate city/district found in ${stateName}`
            );
        }
    });
});
