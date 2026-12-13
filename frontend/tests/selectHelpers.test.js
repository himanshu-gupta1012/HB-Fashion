import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    findTypeaheadMatchIndex,
    getNextOptionIndex
} from '../src/utils/selectHelpers.js';

describe('CustomSelect keyboard and typeahead helpers', () => {
    it('navigates options with wrap-around, Home, and End', () => {
        assert.equal(getNextOptionIndex(-1, 'down', 5), 0);
        assert.equal(getNextOptionIndex(0, 'down', 5), 1);
        assert.equal(getNextOptionIndex(4, 'down', 5), 0);

        assert.equal(getNextOptionIndex(0, 'up', 5), 4);
        assert.equal(getNextOptionIndex(3, 'up', 5), 2);

        assert.equal(getNextOptionIndex(2, 'first', 5), 0);
        assert.equal(getNextOptionIndex(2, 'last', 5), 4);
        assert.equal(getNextOptionIndex(0, 'down', 0), -1);
    });

    it('finds case-insensitive typeahead matches and wraps around', () => {
        const states = ['Delhi', 'Goa', 'Karnataka', 'Maharashtra', 'Uttar Pradesh'];

        assert.equal(findTypeaheadMatchIndex(states, 'ut', 0), 4);
        assert.equal(findTypeaheadMatchIndex(states, 'MA', 0), 3);
        assert.equal(findTypeaheadMatchIndex(states, 'de', 3), 0);
        assert.equal(findTypeaheadMatchIndex(states, 'zz', 0), -1);
    });
});
