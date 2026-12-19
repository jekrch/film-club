/**
 * Runs on the club's site. Passes messages between the watch-along page
 * (`window.postMessage`, tagged `cc: 'watch-page'`) and the extension's
 * background (a `cc-club` port), and answers the page's hello so it knows the
 * extension is here.
 *
 * Only messages from this window itself, on its own origin, are passed on.
 */
(() => {
    if (window.top !== window || window.__ccWatchBridge) return;
    window.__ccWatchBridge = true;

    const VERSION = chrome.runtime.getManifest().version;
    let port = null;
    let retry = 500;

    const toPage = (message) =>
        window.postMessage({ cc: 'watch-ext', ...message }, location.origin);

    const connect = () => {
        try {
            port = chrome.runtime.connect({ name: 'cc-club' });
        } catch {
            // The extension was reloaded or removed: this copy can't reach it any more.
            port = null;
            toPage({ type: 'gone' });
            return;
        }
        retry = 500;
        port.onMessage.addListener((message) => toPage(message));
        port.onDisconnect.addListener(() => {
            port = null;
            void chrome.runtime.lastError;
            // The worker was stopped, most likely; reconnect and tell the page,
            // which links again.
            setTimeout(() => {
                connect();
                if (port) toPage({ type: 'hello', version: VERSION, reconnected: true });
            }, retry);
            retry = Math.min(retry * 2, 10_000);
        });
    };

    window.addEventListener('message', (event) => {
        if (event.source !== window || event.origin !== location.origin) return;
        const message = event.data;
        if (!message || message.cc !== 'watch-page' || typeof message.type !== 'string') return;
        if (message.type === 'hello') {
            toPage({ type: 'hello', version: VERSION });
            return;
        }
        if (!port) connect();
        if (!port) return;
        const { cc: _tag, ...rest } = message;
        try {
            port.postMessage(rest);
        } catch {
            port = null;
        }
    });

    connect();
    toPage({ type: 'hello', version: VERSION });
})();
