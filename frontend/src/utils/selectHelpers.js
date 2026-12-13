/**
 * Computes the next active option index for keyboard navigation in CustomSelect.
 */
export const getNextOptionIndex = (currentIndex, direction, totalOptions) => {
    if (!Number.isInteger(totalOptions) || totalOptions <= 0) {
        return -1;
    }

    if (direction === 'first') return 0;
    if (direction === 'last') return totalOptions - 1;

    if (direction === 'down') {
        if (currentIndex < 0 || currentIndex >= totalOptions - 1) {
            return 0;
        }
        return currentIndex + 1;
    }

    if (direction === 'up') {
        if (currentIndex <= 0) {
            return totalOptions - 1;
        }
        return currentIndex - 1;
    }

    return currentIndex;
};

/**
 * Finds the first option index starting with the typed query (case-insensitive).
 * Falls back to wrapping from index 0 if no match exists after startIndex.
 */
export const findTypeaheadMatchIndex = (options, query, startIndex = 0) => {
    if (!Array.isArray(options) || options.length === 0) return -1;

    const normalizedQuery = typeof query === 'string' ? query.trim().toLowerCase() : '';
    if (!normalizedQuery) return -1;

    const safeStart = Math.max(0, Math.min(startIndex, options.length - 1));

    for (let offset = 0; offset < options.length; offset += 1) {
        const idx = (safeStart + offset) % options.length;
        const candidate = String(options[idx]).toLowerCase();
        if (candidate.startsWith(normalizedQuery)) {
            return idx;
        }
    }

    return -1;
};
