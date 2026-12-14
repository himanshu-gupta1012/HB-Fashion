import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ERROR_BOUNDARY_COPY,
    INITIAL_ERROR_BOUNDARY_STATE,
    getErrorBoundaryDerivedState,
    goHomeFromErrorBoundary,
    logErrorBoundaryFailure,
    resetErrorBoundaryState
} from '../src/utils/errorBoundaryHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '../src');

describe('React ErrorBoundary behavior and integration', () => {
    it('transitions to fallback state on error and resets cleanly on Try Again', () => {
        assert.deepEqual(INITIAL_ERROR_BOUNDARY_STATE, { hasError: false });

        const errorState = getErrorBoundaryDerivedState(new Error('Simulated render crash'));
        assert.deepEqual(errorState, { hasError: true });

        const resetState = resetErrorBoundaryState();
        assert.deepEqual(resetState, { hasError: false });

        assert.equal(ERROR_BOUNDARY_COPY.retryLabel, 'Try Again');
        assert.equal(ERROR_BOUNDARY_COPY.homeLabel, 'Go to Home');
        assert.doesNotMatch(ERROR_BOUNDARY_COPY.message, /stack|Error:|TypeError/i);
    });

    it('resets boundary state and navigates home when Go to Home is triggered', () => {
        const events = [];

        const customResult = goHomeFromErrorBoundary({
            onReset: () => events.push('reset'),
            onGoHome: () => events.push('navigate:/')
        });
        assert.equal(customResult, 'custom');
        assert.deepEqual(events, ['reset', 'navigate:/']);

        const fallbackEvents = [];
        const fallbackResult = goHomeFromErrorBoundary({
            onReset: () => fallbackEvents.push('reset'),
            fallbackNavigate: (target) => fallbackEvents.push(`fallback:${target}`)
        });
        assert.equal(fallbackResult, 'fallback');
        assert.deepEqual(fallbackEvents, ['reset', 'fallback:/']);
    });

    it('logs error details in development only and suppresses raw stacks in production', () => {
        const loggedCalls = [];
        const mockLogger = {
            error: (...args) => loggedCalls.push(args)
        };

        const prodLogged = logErrorBoundaryFailure({
            error: new Error('Internal failure'),
            errorInfo: { componentStack: '\n    at BrokenPage' },
            isDev: false,
            logger: mockLogger
        });
        assert.equal(prodLogged, false);
        assert.equal(loggedCalls.length, 0);

        const devLogged = logErrorBoundaryFailure({
            error: new Error('Internal failure'),
            errorInfo: { componentStack: '\n    at BrokenPage' },
            isDev: true,
            logger: mockLogger
        });
        assert.equal(devLogged, true);
        assert.equal(loggedCalls.length, 1);
    });

    it('implements getDerivedStateFromError, componentDidCatch, accessible fallback UI, and single App.jsx integration', () => {
        const boundarySource = fs.readFileSync(
            path.join(srcDir, 'Components/ErrorBoundary.jsx'),
            'utf8'
        );
        const appSource = fs.readFileSync(path.join(srcDir, 'App.jsx'), 'utf8');
        const boundaryCss = fs.readFileSync(
            path.join(srcDir, 'Components/ErrorBoundary.css'),
            'utf8'
        );

        assert.match(boundarySource, /static\s+getDerivedStateFromError\s*\(/);
        assert.match(boundarySource, /componentDidCatch\s*\(\s*error\s*,\s*errorInfo\s*\)/);
        assert.match(boundarySource, /role="alert"/);
        assert.match(boundarySource, /aria-live="assertive"/);
        assert.match(boundarySource, /type="button"[\s\S]*?onClick=\{this\.handleReset\}/);
        assert.match(boundarySource, /type="button"[\s\S]*?onClick=\{this\.handleGoHome\}/);

        // Single non-redundant boundary positioned around <Routes> inside <main>
        const boundaryMatches = appSource.match(/<ErrorBoundary\b/g) || [];
        assert.equal(boundaryMatches.length, 1);
        assert.match(appSource, /<main[\s\S]*?<ErrorBoundary[\s\S]*?<Routes>/);

        assert.match(boundaryCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
        assert.match(boundaryCss, /:focus-visible/);
    });
});
