import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { rememberSigninReturn, signinState, takeSigninReturn } from './redirectSignin';

/**
 * The round trip, minus Google and the worker: the button's page saves its
 * state and route, the worker's redirect lands on `#cc-signin?…`, the inline
 * return script runs as it would in <head>, and the app takes the result.
 */
const RETURN_SCRIPT = readFileSync(resolve(__dirname, 'signinReturn.inline.js'), 'utf8');
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';

function land(fragment: Record<string, string>): void {
    window.history.replaceState(null, '', `/#cc-signin?${new URLSearchParams(fragment)}`);
    new Function(RETURN_SCRIPT)();
}

beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, '', '/#/films/tt0012345');
});

describe('redirect sign-in round trip', () => {
    it('state is a random hex nonce then this origin, fixed for the page', () => {
        expect(signinState()).toMatch(/^[0-9a-f]{32}:http:\/\/localhost$/);
        expect(signinState()).toBe(signinState());
    });

    it('takes a credential whose state matches, and restores the route', () => {
        rememberSigninReturn();
        land({ credential: TOKEN, state: signinState() });

        expect(window.location.hash).toBe('#/films/tt0012345');
        expect(window.location.href).not.toContain(TOKEN);
        expect(takeSigninReturn()).toEqual({ credential: TOKEN });
        // Once only.
        expect(takeSigninReturn()).toBeNull();
        expect(JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN);
    });

    it('refuses a credential whose state was not saved by this tab', () => {
        rememberSigninReturn();
        land({ credential: TOKEN, state: `${'b'.repeat(32)}:http://localhost` });

        expect(window.location.href).not.toContain(TOKEN);
        expect(takeSigninReturn()).toEqual({ failed: true });
    });

    it('refuses any credential when nothing was saved, and goes home', () => {
        land({ credential: TOKEN, state: signinState() });

        expect(window.location.hash).toBe('#/');
        expect(window.location.href).not.toContain(TOKEN);
        expect(takeSigninReturn()).toEqual({ failed: true });
    });

    it('reports a return that came back without a credential', () => {
        rememberSigninReturn();
        land({ state: signinState() });
        expect(takeSigninReturn()).toEqual({ failed: true });
    });

    it('follows the route as it changes, and never returns off-route', () => {
        rememberSigninReturn();
        window.history.replaceState(null, '', '/#/lists');
        rememberSigninReturn();
        land({ credential: TOKEN, state: signinState() });
        expect(window.location.hash).toBe('#/lists');
    });

    it('leaves every other page load alone', () => {
        new Function(RETURN_SCRIPT)();
        expect(window.location.hash).toBe('#/films/tt0012345');
        expect(takeSigninReturn()).toBeNull();
    });
});
