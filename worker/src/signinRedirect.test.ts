/**
 * @jest-environment node
 */
import { signinRedirect } from './signinRedirect';

const ALLOWED = 'https://www.criterionclub.org,https://criterionclub.org,http://localhost:5173';
const NONCE = 'a'.repeat(32);
const STATE = `${NONCE}:https://criterionclub.org`;
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';

function post(fields: Record<string, string>): Request {
    return new Request('https://worker.example/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
    });
}

function fragmentOf(response: Response): URLSearchParams {
    const location = response.headers.get('Location') ?? '';
    return new URLSearchParams(location.split('#cc-signin?')[1] ?? '');
}

describe('signinRedirect', () => {
    it('sends the credential back to the origin in state, in the fragment', async () => {
        const response = await signinRedirect(
            post({ credential: TOKEN, g_csrf_token: 'x', state: STATE }),
            ALLOWED
        );
        expect(response.status).toBe(303);
        const location = response.headers.get('Location')!;
        expect(location.startsWith('https://criterionclub.org/#cc-signin?')).toBe(true);
        // Nothing before the fragment carries the token: no path, no query.
        expect(location.split('#')[0]).toBe('https://criterionclub.org/');
        expect(fragmentOf(response).get('credential')).toBe(TOKEN);
        expect(fragmentOf(response).get('state')).toBe(STATE);
        expect(response.headers.get('Cache-Control')).toBe('no-store');
        expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    });

    it('returns www and localhost to themselves', async () => {
        for (const origin of ['https://www.criterionclub.org', 'http://localhost:5173']) {
            const response = await signinRedirect(
                post({ credential: TOKEN, state: `${NONCE}:${origin}` }),
                ALLOWED
            );
            expect(response.headers.get('Location')!.startsWith(`${origin}/#`)).toBe(true);
        }
    });

    it('refuses to send anything to an origin off the allowlist', async () => {
        for (const state of [
            `${NONCE}:https://evil.example`,
            `${NONCE}:https://criterionclub.org.evil.example`,
            `${NONCE}:https://criterionclub.org/path`,
            'https://criterionclub.org',
            `short:https://criterionclub.org`,
            '',
        ]) {
            const response = await signinRedirect(post({ credential: TOKEN, state }), ALLOWED);
            expect(response.status).toBe(400);
            expect(response.headers.get('Location')).toBeNull();
            expect(await response.text()).not.toContain(TOKEN);
        }
    });

    it('goes back without a credential when what arrived is not a JWT', async () => {
        for (const credential of ['', 'not-a-token', `${TOKEN}#x`, `a.b.c.d`]) {
            const response = await signinRedirect(post({ credential, state: STATE }), ALLOWED);
            expect(response.status).toBe(303);
            expect(fragmentOf(response).get('credential')).toBeNull();
            expect(fragmentOf(response).get('state')).toBe(STATE);
        }
    });

    it('answers only POST', async () => {
        const response = await signinRedirect(
            new Request('https://worker.example/auth/google'),
            ALLOWED
        );
        expect(response.status).toBe(405);
    });
});
