import { EDITOR_API_URL } from '../config/editorEnv';

/**
 * Sign-in by full-page redirect, for the phones where Google's popup can't
 * work.
 *
 * Google's button normally opens a popup. On a phone that popup is a new tab,
 * and on iOS it can't hand the credential back to the page that opened it or
 * close itself (Google documents redirect mode as required on iOS because of
 * ITP), so a member who signed in was left in a stray tab. On those devices the
 * button instead navigates this tab to Google, which POSTs the credential to
 * the worker (`worker/src/signinRedirect.ts`). The worker sends it back here in
 * the URL fragment, and `signinReturn.inline.js` removes it from the address
 * bar before any other script runs.
 *
 * This module holds both ends of that trip that run in the app: what gets saved
 * before leaving, and what is picked up on return.
 */

/** Where Google posts the credential. It must be an authorized redirect URI. */
export const SIGNIN_REDIRECT_PATH = '/auth/google';

// These keys are repeated in `signinReturn.inline.js`, which can't import them.
const PENDING_KEY = 'cc.signin.pending';
const CREDENTIAL_KEY = 'cc.signin.credential';
const FAILED_KEY = 'cc.signin.failed';

/**
 * True where the popup can't work: every iOS browser (all of them are WebKit
 * under ITP), and touch devices without FedCM, where the popup is a stray tab.
 * Chrome on Android has FedCM, so its button opens an in-page sheet instead
 * (`use_fedcm_for_button` in `gis.ts`) and keeps the popup mode.
 */
export function usesRedirectSignin(): boolean {
    if (!EDITOR_API_URL) return false;
    const ua = navigator.userAgent;
    // iPadOS reports itself as a Mac; the touch points give it away.
    const iOS =
        /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (iOS) return true;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return coarse && !('IdentityCredential' in window);
}

export function signinRedirectUri(): string {
    return `${EDITOR_API_URL}${SIGNIN_REDIRECT_PATH}`;
}

/**
 * The `state` Google posts back alongside the credential: a random value, then
 * this page's origin. The worker returns the member to that origin, checked
 * against its allowlist, so `www.` and the bare domain each come back to
 * themselves. The random part is what the return script matches.
 *
 * One per page load: every button on the page shares it, so whichever one is
 * pressed matches what was saved.
 */
let state: string | null = null;

export function signinState(): string {
    if (!state) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        state = `${nonce}:${window.location.origin}`;
    }
    return state;
}

/**
 * Saves the state and the current route before the button can be pressed. The
 * button is Google's iframe, so the press itself can't be observed. The route is
 * saved again whenever it changes, so the member comes back to wherever they
 * were when they pressed the button.
 */
export function rememberSigninReturn(): void {
    try {
        const returnTo = window.location.hash.startsWith('#/') ? window.location.hash : '#/';
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state: signinState(), returnTo }));
    } catch {
        // Storage refused: the return will fail its state check and say so.
    }
}

export type SigninReturn = { credential: string } | { failed: true } | null;

/**
 * Takes what the return script left, once. Null on every load that isn't the
 * return from a redirect sign-in.
 */
export function takeSigninReturn(): SigninReturn {
    try {
        const credential = sessionStorage.getItem(CREDENTIAL_KEY);
        const failed = sessionStorage.getItem(FAILED_KEY);
        sessionStorage.removeItem(CREDENTIAL_KEY);
        sessionStorage.removeItem(FAILED_KEY);
        if (credential) return { credential };
        if (failed) return { failed: true };
    } catch {
        // Storage unavailable: nothing could have been left.
    }
    return null;
}
