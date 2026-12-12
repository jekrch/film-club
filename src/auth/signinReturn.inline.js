/*
 * Takes a returning redirect sign-in's credential out of the address bar.
 *
 * `vite.config.ts` inlines this file into <head> as a classic script, and the
 * build's CSP allows it by hash. An inline classic script runs while the page
 * is still being parsed, before any deferred script, so it runs ahead of the
 * analytics tag and the app. The token in the fragment must never reach
 * analytics, which records the URL with its hash (HashRouter's routes live
 * there), or stay in history.
 *
 * The worker sends the member back to `/#cc-signin?credential=…&state=…`. This
 * script moves the credential into sessionStorage only if `state` matches the
 * one the tab saved before leaving (a member can't be signed in by a link
 * someone else made). Then it replaces the URL with the route the member left
 * from, whether or not the credential was accepted. `redirectSignin.ts` picks
 * the credential up from there; the keys below must match its own.
 *
 * Plain JavaScript with no imports, because it is pasted into the page as is.
 */
(function () {
    var MARK = '#cc-signin?';
    if (location.hash.indexOf(MARK) !== 0) return;

    var back = '#/';
    try {
        var params = new URLSearchParams(location.hash.slice(MARK.length));
        var pending = JSON.parse(sessionStorage.getItem('cc.signin.pending') || 'null');
        sessionStorage.removeItem('cc.signin.pending');

        if (
            pending &&
            typeof pending.returnTo === 'string' &&
            pending.returnTo.indexOf('#/') === 0
        ) {
            back = pending.returnTo;
        }

        var credential = params.get('credential');
        var matches =
            pending && typeof pending.state === 'string' && params.get('state') === pending.state;
        if (credential && matches) {
            sessionStorage.setItem('cc.signin.credential', credential);
        } else {
            sessionStorage.setItem('cc.signin.failed', '1');
        }
    } catch (e) {
        // Storage refused or the fragment was malformed: the sign-in is lost,
        // but the address bar still has to be cleaned below.
    }

    history.replaceState(history.state, '', location.pathname + location.search + back);
})();
