/**
 * The landing point for Google's redirect-mode sign-in.
 *
 * On iOS the Sign in with Google popup can't hand its credential back to the
 * page that opened it, so the site uses redirect mode there (see
 * `src/auth/redirectSignin.ts`). Google then form-POSTs the ID token here
 * rather than to a JavaScript callback, and this sends the browser back to the
 * site with the token in the URL fragment. A fragment never goes to a server,
 * and the site's first script removes it before anything else on the page runs.
 *
 * This route doesn't verify the token. The site sends it to `/api/session`
 * straight away, which verifies it as it would any other, and nothing here acts
 * on it. Its checks are about where the token goes:
 *
 * - Only to an origin in `ALLOWED_ORIGIN`, read from `state`, so this can't be
 *   used as an open redirect or to send a token anywhere else.
 * - Only something shaped like a JWT goes into the URL.
 *
 * Google's `g_csrf_token` double-submit check can't be done here: its cookie is
 * set on the site's domain and never reaches this one. The `state` nonce does
 * that job instead. The site saves it before leaving and accepts the returned
 * credential only if it comes back unchanged, so a link that someone else
 * forged doesn't sign the member in.
 *
 * Like the image proxy it is unauthenticated, and it is answered before the
 * API's CORS and auth.
 */

export const SIGNIN_REDIRECT_PATH = '/auth/google';

/** Google's form is a few kilobytes at most; a token is around one. */
const MAX_BODY = 16 * 1024;
const MAX_CREDENTIAL = 8 * 1024;

const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
/** `<nonce>:<origin>`, as `signinState()` on the site builds it. */
const STATE_SHAPE = /^([0-9a-f]{32}):(https?:\/\/[^/?#\s]+)$/;

/** No caching and no referrer, so the token can't linger anywhere along the way. */
const BASE_HEADERS = {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
};

function plain(message: string, status: number): Response {
    return new Response(message, {
        status,
        headers: { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
    });
}

export async function signinRedirect(request: Request, allowedOrigins: string): Promise<Response> {
    if (request.method !== 'POST') {
        return new Response(null, { status: 405, headers: { ...BASE_HEADERS, Allow: 'POST' } });
    }

    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY) {
        return plain('Sign-in request too large.', 413);
    }
    const form = new URLSearchParams(body);

    // No origin to return to means nowhere safe to send anything, token or
    // error, so this one answers in place.
    const state = form.get('state') ?? '';
    const match = STATE_SHAPE.exec(state);
    const allowed = allowedOrigins
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    if (!match || !allowed.includes(match[2])) {
        return plain("Sign-in couldn't find its way back to the site. Go back and try again.", 400);
    }
    const origin = match[2];

    const credential = form.get('credential') ?? '';
    const fragment = new URLSearchParams({ state });
    // A missing or malformed credential still goes back with its state, so the
    // site can tell the member the sign-in didn't finish.
    if (credential.length <= MAX_CREDENTIAL && JWT_SHAPE.test(credential)) {
        fragment.set('credential', credential);
    }

    // 303 so the browser follows with a GET, not a repeat of Google's POST.
    return new Response(null, {
        status: 303,
        headers: { ...BASE_HEADERS, Location: `${origin}/#cc-signin?${fragment}` },
    });
}
