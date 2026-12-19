/**
 * Runs in every frame of a streaming site. Finds the film (the largest <video>
 * with something loaded), reports its time to the extension whenever it
 * changes course and every few seconds besides, and, once a watch-along links
 * to it:
 *
 * - shows reactions over the picture as the film reaches them, the club's and
 *   the member's own (the member's own the moment they make one, too);
 * - offers a react bar, shown when the mouse moves (or with Alt+R), so the
 *   member can react without leaving the film. It can be dragged to any
 *   corner, and the cards follow it there.
 *
 * It only reads the player, with one exception the member asks for: a
 * reaction's timecode tapped in the watch-along moves the film there. It
 * never plays or pauses it. Netflix's player breaks when a page sets its
 * video's time, so there the jump goes through Netflix's own player.
 */
(() => {
    if (window.__ccWatchVideo) return;
    window.__ccWatchVideo = true;

    /** How often to look for the film, and to report its time while it plays. */
    const SCAN_MS = 2000;
    const HEARTBEAT_MS = 5000;
    /** A step forward bigger than this is a seek, not the film playing: no burst of cards. */
    const MAX_STEP = 3;
    /** A <video> smaller than this is a preview or an ad tile, not the film. */
    const MIN_AREA = 320 * 180;
    /**
     * A <video> shorter than this (seconds) is an ad, a bumper or a trailer,
     * never the film. Ad-supported sites (Tubi, Peacock, Hulu…) play an ad
     * break in a second <video> while the film's waits, paused: skipping the
     * ad keeps the film picked, so the clock holds at the film's time rather
     * than following the ad's.
     */
    const SHORT_VIDEO = 180;
    /** A reaction of the member's own this far behind the film is shown as soon as it's made. */
    const FRESH_OWN = 30;
    /** How long the React button stays after the mouse stops. */
    const BAR_IDLE_MS = 3200;

    /**
     * Kept clear of the edges, and of the player's own controls: the row along
     * the foot, and the one along the top (the Criterion Channel's Exit
     * fullscreen and Picture in picture, Netflix's back and report buttons),
     * which shows on the same mouse move as the React button.
     */
    const INSET_SIDE = 12;
    const INSET_TOP = 72;
    const INSET_BOTTOM = 88;
    /** The room the cards leave at the far edge as they grow away from the corner. */
    const INSET_FAR = 12;
    /** The React button's slot, at medium size; the cards start past it. */
    const BAR_SLOT = 56;

    const SETTINGS_KEY = 'ccWatchOverlay';
    const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    const SIZES = { s: 0.85, m: 1, l: 1.2 };

    const EVENTS = [
        'play',
        'playing',
        'pause',
        'seeked',
        'seeking',
        'ratechange',
        'waiting',
        'ended',
        'loadedmetadata',
        'emptied',
    ];

    let video = null;
    let port = null;
    let dead = false;
    let lastT = null;

    /** What the linked watch-along sent: its reactions and what the react bar offers. */
    let linked = false;
    let cues = [];
    let knownKeys = null;
    let canReact = false;
    let stampAt = 'open';
    let barState = null;
    let emojiGroups = null;

    /**
     * Where the overlay sits. `corner` is the quarter of the screen it's in,
     * which sets the way it grows; `x` and `y` are its distance from that
     * corner's side and edge, as fractions of the screen, so it keeps its
     * place in a smaller window or in fullscreen. Null is the corner itself.
     */
    let settings = { corner: 'top-right', size: 'm', x: null, y: null };

    // --- Finding the film -------------------------------------------------------

    function allVideos(root, found = []) {
        root.querySelectorAll('video').forEach((v) => found.push(v));
        if (found.length === 0) {
            // Some players keep the <video> inside an open shadow root.
            root.querySelectorAll('*').forEach((el) => {
                if (el.shadowRoot) allVideos(el.shadowRoot, found);
            });
        }
        return found;
    }

    function pick() {
        let best = null;
        let bestScore = 0;
        for (const v of allVideos(document)) {
            if (v.readyState === 0 && v.currentTime === 0) continue;
            if (Number.isFinite(v.duration) && v.duration < SHORT_VIDEO) continue;
            const rect = v.getBoundingClientRect();
            const area = rect.width * rect.height;
            if (area < MIN_AREA) continue;
            const score = area * (v.paused ? 1 : 4);
            if (score > bestScore) {
                best = v;
                bestScore = score;
            }
        }
        return best;
    }

    // --- Reporting --------------------------------------------------------------

    const stateOf = (v) => ({
        type: 'state',
        t: v.currentTime,
        // Buffering counts as stopped: the picture isn't moving.
        playing: !v.paused && !v.ended && v.readyState >= 3,
        rate: v.playbackRate,
        wall: Date.now(),
        duration: Number.isFinite(v.duration) ? v.duration : null,
    });

    function send(message) {
        if (!port) return;
        try {
            port.postMessage(message);
        } catch {
            port = null;
        }
    }

    const report = () => {
        if (video) send(stateOf(video));
    };

    function connect() {
        if (port || dead) return;
        try {
            port = chrome.runtime.connect({ name: 'cc-video' });
        } catch {
            // The extension was reloaded or removed.
            dead = true;
            stop();
            return;
        }
        port.onMessage.addListener(onMessage);
        port.onDisconnect.addListener(() => {
            port = null;
            void chrome.runtime.lastError;
            setTimeout(() => {
                if (video) {
                    connect();
                    report();
                }
            }, 1000);
        });
        report();
    }

    function onEvent(event) {
        if (event.type === 'seeking' || event.type === 'seeked' || event.type === 'emptied') {
            lastT = null;
        }
        report();
    }

    function attach(v) {
        if (video === v) return;
        detach();
        video = v;
        lastT = null;
        EVENTS.forEach((name) => v.addEventListener(name, onEvent));
        v.addEventListener('timeupdate', onTimeUpdate);
        connect();
        report();
    }

    function detach() {
        if (!video) return;
        EVENTS.forEach((name) => video.removeEventListener(name, onEvent));
        video.removeEventListener('timeupdate', onTimeUpdate);
        video = null;
    }

    function stop() {
        detach();
        clearInterval(scanTimer);
        clearInterval(heartbeatTimer);
        cards.remove();
        bar.remove();
    }

    // --- Frames over the picture -------------------------------------------------

    // The overlay is the extension's own page in a frame, so the streaming
    // site's content policy can't stop the club's pictures loading in it. Two
    // frames: the cards, which let every click through to the player, and the
    // react bar, which takes clicks and is only ever as big as itself.
    const OVERLAY_URL = chrome.runtime.getURL('overlay.html');
    const OVERLAY_ORIGIN = new URL(OVERLAY_URL).origin;

    function container() {
        const full = document.fullscreenElement || document.webkitFullscreenElement;
        // A bare <video> in fullscreen draws no children; nothing can go over it.
        if (full && full.tagName !== 'VIDEO' && full.tagName !== 'IFRAME') return full;
        return document.body || document.documentElement;
    }

    function overlayFrame(mode, { interactive, zIndex }) {
        const self = {
            el: null,
            ready: false,
            queue: [],
            width: 0,
            height: 0,
            empty: true,
            shown: true,
        };

        const set = (name, value) => self.el?.style.setProperty(name, value, 'important');

        /** Shows or hides it with a short fade, and sizes it. */
        self.apply = () => {
            if (!self.el) return;
            if (mode === 'cards') {
                // Only ever its opacity. The cards come and go many times a
                // film, and a frame that changes size or visibility under a
                // still mouse makes the browser tell the page the mouse moved:
                // the player then shows its controls, as if it had. Opacity
                // changes nothing the page can feel. The frame never takes
                // clicks.
                set('width', `${self.width}px`);
                set('visibility', 'visible');
                set('pointer-events', 'none');
                set('transition', 'opacity 260ms ease');
                set('opacity', self.shown && !self.empty ? '1' : '0');
                return;
            }
            // The bar fades too, rather than vanishing, for the same reason:
            // it hides itself while the mouse is still, and the player
            // shouldn't hear about it. Hidden, it lets clicks through.
            const sized = self.width > 0 && self.height > 0;
            const visible = self.shown && sized;
            set('width', `${self.width}px`);
            set('height', `${self.height}px`);
            set('visibility', sized ? 'visible' : 'hidden');
            set('transition', visible ? 'opacity 200ms ease' : 'opacity 320ms ease');
            set('opacity', visible ? '1' : '0');
            set('pointer-events', interactive && visible ? 'auto' : 'none');
        };

        self.ensure = () => {
            const parent = container();
            if (self.el && self.el.parentNode === parent) return;
            if (!self.el) {
                const el = document.createElement('iframe');
                el.src = `${OVERLAY_URL}?mode=${mode}`;
                el.title = mode === 'bar' ? 'React to the film' : 'Watch-along reactions';
                if (!interactive) el.setAttribute('aria-hidden', 'true');
                el.setAttribute('allowtransparency', 'true');
                el.tabIndex = interactive ? 0 : -1;
                self.el = el;
                const style = {
                    position: 'fixed',
                    border: '0',
                    margin: '0',
                    padding: '0',
                    'max-width': '90vw',
                    background: 'transparent',
                    // Must match overlay.css. A mismatch with the page's scheme
                    // (a dark site) makes Chrome paint the frame opaque white.
                    'color-scheme': 'light',
                    'z-index': String(zIndex),
                    display: 'block',
                };
                // Important, so a site's own iframe rules can't override them.
                for (const [name, value] of Object.entries(style)) set(name, value);
                el.addEventListener('load', () => {
                    self.ready = true;
                    const pending = self.queue;
                    self.queue = [];
                    pending.forEach(self.post);
                });
            }
            // Into or out of fullscreen. `moveBefore` (Chromium 133+) moves a
            // frame without reloading it, so the cards on screen, an open
            // composer and what's typed in it all come along.
            if (self.el.isConnected && typeof parent.moveBefore === 'function') {
                try {
                    parent.moveBefore(self.el, null);
                    layout();
                    return;
                } catch {
                    // Not movable here (another document, say): reload it below.
                }
            }
            // Anywhere else a moved frame reloads, and what was showing goes.
            self.ready = false;
            self.width = mode === 'cards' ? self.width : 0;
            self.height = 0;
            self.empty = true;
            self.apply();
            layout();
            parent.appendChild(self.el);
        };

        self.post = (message) =>
            self.el?.contentWindow?.postMessage(
                { cc: 'watch-overlay', ...message },
                OVERLAY_ORIGIN
            );

        self.send = (message) => {
            self.ensure();
            if (self.ready) self.post(message);
            else self.queue.push(message);
        };

        self.remove = () => {
            self.el?.remove();
            self.el = null;
            self.ready = false;
            self.queue = [];
            self.height = 0;
        };

        self.set = set;
        return self;
    }

    const cards = overlayFrame('cards', { interactive: false, zIndex: 2147483646 });
    const bar = overlayFrame('bar', { interactive: true, zIndex: 2147483647 });

    /**
     * Pins both frames where the member put them: the bar at its place, the
     * cards just past it, growing away from its corner. Always on screen.
     */
    function layout() {
        const scale = SIZES[settings.size] ?? 1;
        const [vertical, horizontal] = settings.corner.split('-');
        const width = window.innerWidth;
        const height = window.innerHeight;
        const slot = canReact ? Math.round(BAR_SLOT * scale) : 0;
        const barW = bar.el ? bar.width : 0;
        const barH = bar.el ? bar.height : 0;
        const fromEdge = Math.round(
            Math.min(
                Math.max(
                    0,
                    settings.y === null
                        ? vertical === 'top'
                            ? INSET_TOP
                            : INSET_BOTTOM
                        : settings.y * height
                ),
                Math.max(0, height - Math.max(barH, slot) - 4)
            )
        );
        const fromSide = Math.round(
            Math.min(
                Math.max(0, settings.x === null ? INSET_SIDE : settings.x * width),
                Math.max(0, width - Math.max(barW, 120) - 4)
            )
        );
        const anchor = (frame, offset) => {
            frame.set(vertical, `${offset}px`);
            frame.set(vertical === 'top' ? 'bottom' : 'top', 'auto');
            frame.set(horizontal, `${fromSide}px`);
            frame.set(horizontal === 'left' ? 'right' : 'left', 'auto');
        };
        if (bar.el) anchor(bar, fromEdge);
        if (cards.el) {
            // The cards' frame has a little more room round them than the
            // bar's, for their shadows: start it that much further out so
            // the two still line up.
            const extra = Math.round(4 * scale);
            const anchorCards = (offset) => {
                cards.set(vertical, `${offset}px`);
                cards.set(vertical === 'top' ? 'bottom' : 'top', 'auto');
                cards.set(horizontal, `${Math.max(0, fromSide - extra)}px`);
                cards.set(horizontal === 'left' ? 'right' : 'left', 'auto');
            };
            anchorCards(Math.max(0, fromEdge + slot - Math.round(12 * scale)));
            cards.set('height', `${Math.max(160, height - fromEdge - slot - INSET_FAR + 12)}px`);
        }
    }

    const fraction = (value) =>
        typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
            ? value
            : null;

    function readSettings(value) {
        const next = { corner: 'top-right', size: 'm', ...(value || {}) };
        if (!CORNERS.includes(next.corner)) next.corner = 'top-right';
        if (!(next.size in SIZES)) next.size = 'm';
        next.x = fraction(next.x);
        next.y = fraction(next.y);
        return next;
    }

    try {
        chrome.storage.local.get(SETTINGS_KEY, (stored) => {
            settings = readSettings(stored?.[SETTINGS_KEY]);
            layout();
        });
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes[SETTINGS_KEY]) return;
            moveTo(readSettings(changes[SETTINGS_KEY].newValue));
        });
    } catch {
        // No storage: the default corner and size.
    }

    /** Moves to new settings, gliding the bar from where it was to where it goes. */
    function moveTo(next, from = bar.el?.getBoundingClientRect()) {
        settings = next;
        // Cleared, not set to none: an !important transform would override
        // the glide below (and every other animation of the frame).
        bar.el?.style.removeProperty('transform');
        layout();
        if (!bar.el || !from || !bar.el.animate) return;
        const to = bar.el.getBoundingClientRect();
        const dx = from.left - to.left;
        const dy = from.top - to.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
            // Put down where it was dropped: a soft settle from the lift.
            bar.el.animate([{ transform: 'scale(1.04)' }, { transform: 'scale(1)' }], {
                duration: 420,
                easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)',
            });
            return;
        }
        bar.el.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
            { duration: 560, easing: 'cubic-bezier(0.2, 1.15, 0.3, 1)' }
        );
    }

    const onLayoutChange = () => {
        if (cards.el) cards.ensure();
        if (bar.el) {
            bar.ensure();
            syncBar();
        }
        layout();
    };
    document.addEventListener('fullscreenchange', onLayoutChange);
    document.addEventListener('webkitfullscreenchange', onLayoutChange);
    window.addEventListener('resize', layout, { passive: true });

    // --- Messages from the frames -------------------------------------------------

    /** The film's time when the bar opened, for "time it when I start". */
    let barOpenedT = null;
    let barOpen = false;

    window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || typeof data.cc !== 'string') return;
        const from =
            cards.el && event.source === cards.el.contentWindow
                ? cards
                : bar.el && event.source === bar.el.contentWindow
                  ? bar
                  : null;
        if (!from) return;

        if (data.cc === 'watch-overlay-size') {
            const width = Number(data.width);
            const height = Number(data.height);
            if (Number.isFinite(width))
                from.width = Math.max(0, Math.min(width, window.innerWidth));
            if (Number.isFinite(height))
                from.height = Math.max(0, Math.min(height, window.innerHeight));
            if (typeof data.empty === 'boolean') from.empty = data.empty;
            from.apply();
            // A bigger bar (the composer opening) may need nudging back on
            // screen: it glides there rather than jumping.
            if (from === bar && !press) {
                const before = bar.el?.getBoundingClientRect();
                layout();
                const after = bar.el?.getBoundingClientRect();
                if (before && after && bar.el.animate) {
                    const [vertical, horizontal] = settings.corner.split('-');
                    const dx =
                        horizontal === 'left'
                            ? before.left - after.left
                            : before.right - after.right;
                    const dy =
                        vertical === 'top' ? before.top - after.top : before.bottom - after.bottom;
                    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                        bar.el.animate(
                            [
                                { transform: `translate(${dx}px, ${dy}px)` },
                                { transform: 'translate(0, 0)' },
                            ],
                            { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                        );
                    }
                }
            }
            return;
        }
        if (data.cc !== 'watch-overlay-ui' || from !== bar) return;
        switch (data.type) {
            case 'open':
                barOpen = true;
                // The cards step back while the composer is open, rather
                // than showing through it.
                cards.shown = false;
                cards.apply();
                barOpenedT = video ? video.currentTime : null;
                if (barOpenedT !== null) bar.post({ type: 'opened', t: barOpenedT });
                if (emojiGroups) bar.post({ type: 'emoji', groups: emojiGroups });
                showBar();
                break;
            case 'close':
                barOpen = false;
                cards.shown = true;
                cards.apply();
                barOpenedT = null;
                // Hand the keys back to the player.
                bar.el?.blur();
                window.focus();
                showBar();
                break;
            case 'react':
                react(data);
                break;
            case 'press':
                startPress(Number(data.sx), Number(data.sy));
                break;
            case 'press-move':
                movePress(Number(data.sx), Number(data.sy));
                break;
            case 'press-up':
                endPress(Number(data.sx), Number(data.sy));
                break;
            default:
                break;
        }
    });

    // --- Dragging the bar ------------------------------------------------------------
    //
    // A press on the bar's handle starts here. The pointer soon leaves the
    // bar's frame, so the drag is followed from whichever side sees it: the
    // frame's own events while it's over it, the page's once it isn't. Both
    // speak in screen coordinates.

    let press = null;

    function startPress(sx, sy) {
        if (!Number.isFinite(sx) || !Number.isFinite(sy) || !bar.el) return;
        press = { sx, sy, dragging: false };
    }

    function movePress(sx, sy) {
        if (!press || !Number.isFinite(sx) || !Number.isFinite(sy)) return;
        const dx = sx - press.sx;
        const dy = sy - press.sy;
        press.dx = dx;
        press.dy = dy;
        if (!press.dragging) {
            if (Math.hypot(dx, dy) < 5) return;
            press.dragging = true;
            bar.post({ type: 'press-drag' });
            // From here the page sees every move, even over the bar.
            bar.set('pointer-events', 'none');
            if (cards.el) cards.set('opacity', '0.2');
        }
        // Lifted while it moves.
        bar.set('transition', 'none');
        bar.set('transform', `translate(${dx}px, ${dy}px) scale(1.04)`);
        showBar();
    }

    function endPress(sx, sy) {
        if (!press) return;
        if (Number.isFinite(sx) && Number.isFinite(sy)) movePress(sx, sy);
        const press0 = press;
        const { dragging } = press;
        press = null;
        bar.post({ type: 'press-end', click: !dragging });
        if (!dragging || !bar.el) return;
        // It stays where it's dropped. Its quarter of the screen decides
        // which way it grows; its place is kept as a distance from that
        // quarter's corner. (The rect is read without the lift.)
        bar.set('transform', `translate(${press0.dx ?? 0}px, ${press0.dy ?? 0}px)`);
        const rect = bar.el.getBoundingClientRect();
        const width = window.innerWidth;
        const height = window.innerHeight;
        const top = rect.top + rect.height / 2 < height / 2;
        const left = rect.left + rect.width / 2 < width / 2;
        const corner = `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`;
        const fromSide = left ? rect.left : width - rect.right;
        const fromEdge = top ? rect.top : height - rect.bottom;
        bar.apply();
        if (cards.el) cards.apply();
        moveTo(
            {
                ...settings,
                corner,
                x: Math.min(1, Math.max(0, fromSide / width)),
                y: Math.min(1, Math.max(0, fromEdge / height)),
            },
            rect
        );
        try {
            chrome.storage.local.set({ [SETTINGS_KEY]: settings });
        } catch {
            // Kept for this page only.
        }
        showBar();
    }

    window.addEventListener(
        'pointermove',
        (event) => {
            if (press) movePress(event.screenX, event.screenY);
        },
        { capture: true, passive: true }
    );
    window.addEventListener(
        'pointerup',
        (event) => {
            if (press) endPress(event.screenX, event.screenY);
        },
        true
    );

    function react(data) {
        if (!video || !canReact) return;
        const parts = Array.isArray(data.parts)
            ? data.parts.filter((part) => typeof part === 'string').slice(0, 12)
            : [];
        const text = typeof data.text === 'string' ? data.text.trim().slice(0, 280) : '';
        if (parts.length === 0 && !text) return;
        // The moment is when the bar opened, or when it's sent, as the member
        // prefers, as in the watch-along's own tray.
        const t = stampAt === 'open' && barOpenedT !== null ? barOpenedT : video.currentTime;
        send({ type: 'react', t, parts, text: text || null });
    }

    // --- The react bar ------------------------------------------------------------

    let barHideTimer = 0;

    function syncBar() {
        if (!barState) return;
        bar.send({ type: 'state', ...barState });
    }

    function showBar() {
        if (!linked || !canReact) {
            bar.shown = false;
            bar.apply();
            return;
        }
        bar.ensure();
        bar.shown = true;
        bar.apply();
        clearTimeout(barHideTimer);
        if (!barOpen) {
            barHideTimer = setTimeout(() => {
                if (barOpen) return;
                bar.shown = false;
                bar.apply();
            }, BAR_IDLE_MS);
        }
    }

    const isTyping = (target) =>
        target instanceof Element &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    // Capture, and pointer events too: some players stop mouse events from
    // reaching the page.
    // Only a real move: the browser also reports a "move" with the mouse at
    // the same place when something changes under it, and that shouldn't
    // bring the button up.
    let lastMouse = null;
    const onMove = (event) => {
        const at = `${event.screenX},${event.screenY}`;
        if (at === lastMouse) return;
        lastMouse = at;
        if (linked && canReact) showBar();
    };
    window.addEventListener('mousemove', onMove, { capture: true, passive: true });
    window.addEventListener('pointermove', onMove, { capture: true, passive: true });

    // A click anywhere else on the page closes the open composer.
    window.addEventListener(
        'pointerdown',
        () => {
            if (barOpen && !press) bar.post({ type: 'close' });
        },
        { capture: true, passive: true }
    );

    window.addEventListener(
        'keydown',
        (event) => {
            if (!linked || !canReact || !event.altKey || event.code !== 'KeyR') return;
            if (event.ctrlKey || event.metaKey || isTyping(event.target)) return;
            event.preventDefault();
            event.stopPropagation();
            showBar();
            bar.send({ type: 'toggle' });
            bar.el?.focus();
        },
        true
    );

    // --- Reactions over the picture -----------------------------------------------

    // --- Jumping the film --------------------------------------------------------
    //
    // The one thing this does to the player, and only when the member asks:
    // a reaction's timecode tapped in the watch-along moves the film there.
    // Most players take a plain change of the <video>'s time. Netflix's
    // doesn't, so on Netflix the jump goes through its own player, from
    // netflix-seek.js in the page itself.

    const onNetflix = /(^|\.)netflix\.com$/.test(location.hostname);

    function seekFilm(t) {
        if (!video) {
            send({ type: 'seek-result', ok: false, t });
            return;
        }
        const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 1) : t;
        const target = Math.max(0, Math.min(t, end));
        try {
            if (onNetflix) {
                window.postMessage(
                    { cc: 'watch-film-seek', ms: Math.round(target * 1000) },
                    location.origin
                );
            } else {
                video.currentTime = target;
            }
        } catch {
            send({ type: 'seek-result', ok: false, t: target });
            return;
        }
        // Did it get there? Players take a moment, longer when they have to
        // fetch the new part of the film.
        const startedAt = Date.now();
        const check = () => {
            const there = video && Math.abs(video.currentTime - target) < 2.5;
            if (there || Date.now() - startedAt > 2500) {
                send({ type: 'seek-result', ok: Boolean(there), t: target });
                // The reaction that was tapped, over the picture where it belongs.
                if (there && linked) {
                    for (const cue of cues) {
                        if (Math.abs(cue.at - target) < 0.6) cards.send({ type: 'cue', cue });
                    }
                }
                return;
            }
            setTimeout(check, 150);
        };
        setTimeout(check, 150);
    }

    function onMessage(message) {
        if (message?.type === 'seek') {
            if (typeof message.t === 'number' && Number.isFinite(message.t)) seekFilm(message.t);
            return;
        }
        if (message?.type === 'emoji') {
            emojiGroups = Array.isArray(message.groups) ? message.groups : null;
            if (bar.el && emojiGroups) bar.send({ type: 'emoji', groups: emojiGroups });
            return;
        }
        if (message?.type !== 'cues') return;
        const wasLinked = linked;
        const couldReact = canReact;
        linked = Boolean(message.linked);
        cues = Array.isArray(message.cues) ? [...message.cues].sort((a, b) => a.at - b.at) : [];
        canReact = linked && Boolean(message.canReact);
        stampAt = message.stampAt === 'send' ? 'send' : 'open';
        barState = {
            quick: Array.isArray(message.quick) ? message.quick : [],
            favourites: Array.isArray(message.favourites) ? message.favourites : [],
            recents: Array.isArray(message.recents) ? message.recents : [],
            library: Array.isArray(message.library) ? message.library : [],
            skinTone: Number(message.skinTone) || 0,
            origin: typeof message.origin === 'string' ? message.origin : null,
        };

        if (!linked) {
            knownKeys = null;
            barOpen = false;
            bar.remove();
            if (wasLinked) cards.send({ type: 'status', text: 'Watch-along unlinked' });
            setTimeout(() => {
                if (!linked) cards.remove();
            }, 4000);
            return;
        }

        if (couldReact !== canReact) layout();
        if (!wasLinked) cards.send({ type: 'status', text: 'Watch-along linked' });

        // The member's own new reactions show at once, wherever they made them.
        const now = video ? video.currentTime : null;
        if (knownKeys && now !== null) {
            for (const cue of cues) {
                if (knownKeys.has(cue.key) || !cue.own) continue;
                if (cue.at <= now + 0.5 && cue.at >= now - FRESH_OWN) {
                    cards.send({ type: 'cue', cue });
                }
            }
        }
        knownKeys = new Set(cues.map((cue) => cue.key));
        // Every picture the film will reach, fetched ahead, so a card never
        // arrives before its emoji.
        const urls = new Set();
        for (const cue of cues) {
            if (cue.avatar) urls.add(cue.avatar);
            cue.parts?.forEach((part) => part.src && urls.add(part.src));
        }
        if (urls.size > 0) cards.send({ type: 'prefetch', urls: [...urls] });
        // From here on, only what the film reaches next.
        lastT = now;

        if (canReact) {
            const fresh = !bar.el;
            syncBar();
            if (fresh) {
                if (emojiGroups) bar.send({ type: 'emoji', groups: emojiGroups });
                showBar();
            }
        } else if (bar.el) {
            bar.remove();
        }
    }

    function onTimeUpdate() {
        if (!video || !linked || cues.length === 0) return;
        const t = video.currentTime;
        const previous = lastT;
        lastT = t;
        if (previous === null || t < previous || t - previous > MAX_STEP) return;
        for (const cue of cues) {
            if (cue.at > t) break;
            if (cue.at > previous) cards.send({ type: 'cue', cue });
        }
    }

    // --- Watching for the film ----------------------------------------------------

    const scan = () => {
        const found = pick();
        if (found) {
            attach(found);
        } else if (video && !video.isConnected) {
            // The film has gone (the player closed): stop offering it.
            detach();
            if (port) {
                port.disconnect();
                port = null;
            }
        }
    };
    const scanTimer = setInterval(scan, SCAN_MS);
    const heartbeatTimer = setInterval(report, HEARTBEAT_MS);
    scan();
})();
