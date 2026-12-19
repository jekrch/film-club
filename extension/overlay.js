/**
 * Drawn over the film, in one of two modes (`?mode=`):
 *
 * - `cards`: the reactions, one small card each, springing in at the corner
 *   the member chose and stepping aside for the next. video.js, in the
 *   streaming page, decides when; this only draws.
 * - `bar`: the react bar. A "React" button that opens into a composer like
 *   the watch-along's own tray: pick several emoji (or the club's uploads),
 *   add a line, send; hold one to send it alone. A full picker with search,
 *   and settings for where the overlay sits and how big it is. The button can
 *   be dragged to any corner.
 *
 * Settings live in the extension's storage, so they hold on every site.
 * Everything is built from text and checked image addresses, never HTML.
 */

const CLUB_ORIGINS = [
    'https://www.criterionclub.org',
    'https://criterionclub.org',
    'http://localhost:5173',
    'http://localhost:4173',
];

const SETTINGS_KEY = 'ccWatchOverlay';
const DEFAULT_SETTINGS = { corner: 'top-right', size: 'm', x: null, y: null };
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const SIZES = { s: 0.85, m: 1, l: 1.2 };

/** How long a card stays, and how many show at once. */
const HOLD_MS = 7000;
const STATUS_MS = 2600;
const MAX_SHOWN = 4;
/** No card is pushed out before it's been up this long, however many arrive. */
const MIN_DWELL_MS = 2200;
/** Cards arriving together come in one after another, this far apart. */
const STAGGER_MS = 220;
/** Waiting cards past this many: the oldest waiting are let go (a long burst). */
const MAX_WAITING = 12;
const MAX_TEXT = 280;
const MAX_PARTS = 12;
/** How long a press lasts to send an emoji alone. */
const PRESS_MS = 420;

const GROUP_ICONS = {
    smileys: '😀',
    people: '👋',
    nature: '🐻',
    food: '🍔',
    travel: '✈️',
    activities: '⚽',
    objects: '💡',
    symbols: '🔣',
    flags: '🏳️',
};

const mode = new URLSearchParams(location.search).get('mode') === 'bar' ? 'bar' : 'cards';
const list = document.getElementById('toasts');
const barRoot = document.getElementById('bar');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Each frame keeps only its own part, so the other takes no room.
(mode === 'bar' ? list : barRoot).remove();

// --- Motion ------------------------------------------------------------------------

/**
 * A spring as a CSS `linear()` curve: a damped oscillator sampled from rest
 * to settled. Falls back to an ease-out where `linear()` isn't supported.
 */
function spring(stiffness, damping, mass = 1) {
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const wd = w0 * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta));
    const at = (t) =>
        zeta < 1
            ? 1 -
              Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
            : 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    const seconds = Math.min(1.4, 6.5 / (zeta * w0));
    const steps = 48;
    const points = [];
    for (let i = 0; i <= steps; i++)
        points.push(i === steps ? 1 : +at((seconds * i) / steps).toFixed(4));
    const supported = CSS.supports('transition-timing-function', 'linear(0, 1)');
    return {
        easing: supported ? `linear(${points.join(', ')})` : 'cubic-bezier(0.22, 1, 0.36, 1)',
        duration: Math.round(seconds * 1000),
    };
}

/** For things arriving and moving: settles with the faintest overshoot. */
const GLIDE = spring(240, 25);
/** For emoji popping in: a livelier bounce. */
const POP = spring(460, 17);
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)';

function animate(node, keyframes, options) {
    if (!node?.animate) return null;
    if (reduceMotion) {
        const last = keyframes[keyframes.length - 1];
        return node.animate(
            [{ opacity: keyframes[0].opacity ?? 1 }, { opacity: last.opacity ?? 1 }],
            { duration: Math.min(options.duration ?? 200, 200), fill: options.fill }
        );
    }
    return node.animate(keyframes, options);
}

// --- Settings ----------------------------------------------------------------------

let settings = { ...DEFAULT_SETTINGS };
const sideOf = () => (settings.corner.endsWith('left') ? -1 : 1);
const atTop = () => settings.corner.startsWith('top');
const remPx = () => 16 * (SIZES[settings.size] ?? 1);

const fraction = (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;

function readSettings(value) {
    const next = { ...DEFAULT_SETTINGS, ...(value || {}) };
    if (!CORNERS.includes(next.corner)) next.corner = DEFAULT_SETTINGS.corner;
    if (!(next.size in SIZES)) next.size = DEFAULT_SETTINGS.size;
    next.x = fraction(next.x);
    next.y = fraction(next.y);
    return next;
}

function applySettings() {
    document.documentElement.style.fontSize = `${remPx()}px`;
    document.body.dataset.corner = settings.corner;
    if (mode === 'bar' && view === 'settings') renderPanel();
    reportSize();
}

function saveSettings(patch) {
    settings = readSettings({ ...settings, ...patch });
    applySettings();
    chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

chrome.storage.local.get(SETTINGS_KEY, (stored) => {
    settings = readSettings(stored?.[SETTINGS_KEY]);
    applySettings();
});
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[SETTINGS_KEY]) return;
    settings = readSettings(changes[SETTINGS_KEY].newValue);
    applySettings();
});

// --- Helpers -------------------------------------------------------------------------

const isClubUrl = (value) => {
    try {
        return CLUB_ORIGINS.includes(new URL(value).origin);
    } catch {
        return false;
    }
};

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const ICONS = {
    smile: 'M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z',
    close: 'M6 18 18 6M6 6l12 12',
    tune: 'M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75',
    send: 'M4.5 10.5 12 3m0 0 7.5 7.5M12 3v18',
    search: 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z',
    star: 'M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z',
    clock: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    photo: 'm2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z',
    grid: 'M13.5 16.875h3.375m0 0h3.375m-3.375 0V13.5m0 3.375v3.375M6 10.5h2.25a2.25 2.25 0 0 0 2.25-2.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v2.25A2.25 2.25 0 0 0 6 10.5Zm0 9.75h2.25A2.25 2.25 0 0 0 10.5 18v-2.25a2.25 2.25 0 0 0-2.25-2.25H6a2.25 2.25 0 0 0-2.25 2.25V18A2.25 2.25 0 0 0 6 20.25Zm9.75-9.75H18a2.25 2.25 0 0 0 2.25-2.25V6A2.25 2.25 0 0 0 18 3.75h-2.25A2.25 2.25 0 0 0 13.5 6v2.25a2.25 2.25 0 0 0 2.25 2.25Z',
};

function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
}

function iconButton(name, label, onClick) {
    const button = el('button', 'icon-button');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.appendChild(icon(name));
    button.addEventListener('click', onClick);
    return button;
}

const toParent = (message) => window.parent.postMessage(message, '*');

/** The site's Twemoji file for an emoji, as the watch-along names them. */
const twemojiFile = (emoji) => {
    const points = Array.from(emoji, (char) => char.codePointAt(0).toString(16));
    const named = emoji.includes('‍') ? points : points.filter((cp) => cp !== 'fe0f');
    return `${named.join('-')}.svg`;
};

/** An image for a part, or the bare character when the picture won't load. */
function glyph({ src, alt }, className = '') {
    if (src && isClubUrl(src)) {
        const img = el('img', className);
        img.alt = alt || '';
        img.src = src;
        img.decoding = 'async';
        img.draggable = false;
        img.addEventListener('error', () => {
            if (alt && src.includes('/emoji/'))
                img.replaceWith(el('span', `${className} text`, alt));
            else img.remove();
        });
        return img;
    }
    return el('span', `${className} text`, alt || '');
}

/**
 * A part in the composer and picker: the system's own emoji at once, and the
 * club's Twemoji faded in over it as soon as it's loaded, so nothing is ever
 * blank while pictures arrive. An uploaded reaction has no stand-in; its cell
 * stays quiet until it's in.
 */
function pictured(info) {
    const wrap = el('span', 'glyph');
    const emoji = !info.part?.startsWith('/images/reactions/');
    if (emoji) wrap.appendChild(el('span', 'native', info.part || info.alt || ''));
    if (info.src && isClubUrl(info.src)) {
        const img = el('img');
        img.alt = '';
        img.draggable = false;
        img.decoding = 'async';
        const loaded = () => wrap.classList.add('loaded');
        img.addEventListener('load', loaded);
        img.addEventListener('error', () => img.remove());
        img.src = info.src;
        // Already in the cache: no fade, no flicker.
        if (img.complete && img.naturalWidth > 0) loaded();
        wrap.appendChild(img);
    }
    return wrap;
}

/**
 * Pictures fetched ahead, a few at a time when the frame is idle, so they're
 * in the cache by the time they're needed: the reactions the film will
 * reach, and the picker's first pages.
 */
const prefetched = new Set();
const prefetchQueue = [];
let prefetching = false;
const idle = (fn) =>
    window.requestIdleCallback
        ? window.requestIdleCallback(fn, { timeout: 400 })
        : setTimeout(fn, 60);

function prefetch(urls) {
    for (const url of urls) {
        if (typeof url !== 'string' || prefetched.has(url) || !isClubUrl(url)) continue;
        prefetched.add(url);
        prefetchQueue.push(url);
    }
    if (prefetching || prefetchQueue.length === 0) return;
    prefetching = true;
    const step = () => {
        for (const url of prefetchQueue.splice(0, 24)) {
            const img = new Image();
            img.decoding = 'async';
            img.src = url;
        }
        if (prefetchQueue.length > 0) idle(step);
        else prefetching = false;
    };
    idle(step);
}

// --- Size --------------------------------------------------------------------------

/**
 * Tells the page what this frame needs: the bar its own box, so it covers
 * nothing else and takes no clicks it shouldn't; the cards a width and
 * whether there's anything to show. Only numbers cross.
 */
let lastReport = '';
/** The open composer's frame: the composer with the picker, and room for its shadow. */
const OPEN_WIDTH_REM = 24.5;
const OPEN_HEIGHT_REM = 35;
function reportSize() {
    let message;
    if (mode === 'bar') {
        const rect = barRoot.getBoundingClientRect();
        const has = barRoot.children.length > 0;
        message = {
            cc: 'watch-overlay-size',
            // Open, the frame is the composer at its biggest (with the
            // picker), whatever it shows now, so it never resizes while open.
            width: !has ? 0 : open ? Math.ceil(remPx() * OPEN_WIDTH_REM) : Math.ceil(rect.width),
            height: !has ? 0 : open ? Math.ceil(remPx() * OPEN_HEIGHT_REM) : Math.ceil(rect.height),
        };
    } else {
        message = {
            cc: 'watch-overlay-size',
            width: Math.ceil(remPx() * 23),
            empty: list.children.length === 0,
        };
    }
    const key = JSON.stringify(message);
    if (key === lastReport) return;
    lastReport = key;
    toParent(message);
}
new ResizeObserver(reportSize).observe(mode === 'bar' ? barRoot : list);
new MutationObserver(reportSize).observe(mode === 'bar' ? barRoot : list, { childList: true });

// --- Cards ----------------------------------------------------------------------------

/** Changes the stack and glides every card that moved to its new place. */
function flip(change) {
    const before = new Map(
        [...list.children].map((card) => [card, card.getBoundingClientRect().top])
    );
    change();
    for (const card of list.children) {
        const was = before.get(card);
        if (was === undefined) continue;
        const dy = was - card.getBoundingClientRect().top;
        if (Math.abs(dy) < 0.5) continue;
        animate(card, [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], {
            duration: GLIDE.duration,
            easing: GLIDE.easing,
            composite: 'add',
        });
    }
}

function leave(card) {
    if (card.dataset.leaving) return;
    card.dataset.leaving = '1';
    const side = sideOf();
    clearTimeout(card._leaveTimer);
    const out = animate(
        card,
        [
            { opacity: 1, transform: 'none', filter: 'blur(0)' },
            {
                opacity: 0,
                transform: `translateX(${side * 14}px) scale(0.96)`,
                filter: 'blur(3px)',
            },
        ],
        { duration: 460, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    );
    const remove = () => {
        flip(() => card.remove());
        pump();
    };
    if (out) out.finished.then(remove, remove);
    else remove();
}

// --- The queue ----------------------------------------------------------------------
//
// Cards don't all land at once. A burst (several reactions in the same few
// seconds) comes in one after another, and no card is pushed out before it's
// had time to be seen.

const waiting = [];
let pumpTimer = 0;
let lastShownAt = 0;

const live = () => [...list.children].filter((child) => !child.dataset.leaving);

function enqueue(card, holdMs, key) {
    if (key) {
        // The same reaction again while its card is up: keep that card up longer.
        const showing = live().find((child) => child.dataset.key === key);
        if (showing) {
            keepUp(showing, holdMs);
            return;
        }
        if (waiting.some((item) => item.key === key)) return;
        card.dataset.key = key;
    }
    waiting.push({ card, holdMs, key });
    if (waiting.length > MAX_WAITING) waiting.splice(0, waiting.length - MAX_WAITING);
    pump();
}

function pump() {
    clearTimeout(pumpTimer);
    if (waiting.length === 0) return;
    const now = Date.now();
    const gap = lastShownAt + STAGGER_MS - now;
    if (gap > 0) {
        pumpTimer = setTimeout(pump, gap);
        return;
    }
    const up = live();
    if (up.length >= MAX_SHOWN) {
        // The oldest is the one furthest from the corner.
        const oldest = atTop() ? up[up.length - 1] : up[0];
        const age = now - Number(oldest.dataset.shownAt || 0);
        if (age < MIN_DWELL_MS) {
            pumpTimer = setTimeout(pump, MIN_DWELL_MS - age);
            return;
        }
        leave(oldest);
    }
    const next = waiting.shift();
    show(next.card, next.holdMs);
    lastShownAt = Date.now();
    if (waiting.length > 0) pumpTimer = setTimeout(pump, STAGGER_MS);
}

/** Restarts a card's time on screen, with a small nod so it's seen. */
function keepUp(card, holdMs) {
    clearTimeout(card._leaveTimer);
    card._leaveTimer = setTimeout(() => leave(card), holdMs);
    card._life?.cancel();
    card._life = animate(
        card.querySelector('.life'),
        [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
        { duration: holdMs, easing: 'linear', fill: 'forwards' }
    );
    animate(card, [{ transform: 'scale(1.03)' }, { transform: 'scale(1)' }], {
        duration: POP.duration,
        easing: POP.easing,
        composite: 'add',
    });
}

function show(card, holdMs) {
    card.dataset.shownAt = String(Date.now());
    // The newest card sits nearest the corner; the rest step away from it.
    flip(() => (atTop() ? list.prepend(card) : list.append(card)));

    const side = sideOf();
    animate(card, [{ transform: `translateX(${side * 36}px) scale(0.9)` }, { transform: 'none' }], {
        duration: GLIDE.duration,
        easing: GLIDE.easing,
    });
    animate(
        card,
        [
            { opacity: 0, filter: 'blur(10px)' },
            { opacity: 1, filter: 'blur(0)' },
        ],
        { duration: 360, easing: EASE_OUT }
    );
    const tint = card.style.getPropertyValue('--tint') || '255, 255, 255';
    // A glow in the member's colour, fading back to the card's own shadow.
    animate(
        card,
        [
            {
                offset: 0,
                boxShadow: `0 0 0 1px rgba(${tint}, 0.55) inset, 0 0 1.2rem rgba(${tint}, 0.5), 0 0 0 rgba(0, 0, 0, 0)`,
            },
        ],
        { duration: 2200, easing: EASE_OUT }
    );

    const face = card.querySelector('.face');
    animate(
        face,
        [
            { transform: 'scale(0.4)', opacity: 0 },
            { transform: 'none', opacity: 1 },
        ],
        {
            duration: POP.duration,
            easing: POP.easing,
            delay: 70,
            fill: 'backwards',
        }
    );
    card.querySelectorAll('.part, .count').forEach((part, i) => {
        animate(
            part,
            [
                { transform: 'scale(0.2) rotate(-18deg)', opacity: 0 },
                { transform: 'none', opacity: 1 },
            ],
            { duration: POP.duration, easing: POP.easing, delay: 150 + i * 70, fill: 'backwards' }
        );
    });
    animate(
        card.querySelector('.text'),
        [
            { opacity: 0, transform: 'translateY(4px)' },
            { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: EASE_OUT, delay: 180, fill: 'backwards' }
    );
    card._life = animate(
        card.querySelector('.life'),
        [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
        { duration: holdMs, easing: 'linear', fill: 'forwards' }
    );
    card._leaveTimer = setTimeout(() => leave(card), holdMs);
}

function cueCard(cue) {
    const emojiOnly = !cue.text && Array.isArray(cue.parts) && cue.parts.length > 0;
    const card = el('li', `toast${cue.own ? ' own' : ''}${emojiOnly ? ' jumbo' : ''}`);
    card.style.setProperty('--tint', cue.tint || '255, 255, 255');

    if (cue.avatar && isClubUrl(cue.avatar)) {
        const face = el('img', 'face');
        face.alt = '';
        face.src = cue.avatar;
        face.addEventListener('error', () => face.remove());
        card.appendChild(face);
    }

    const body = el('div', 'body');
    if (cue.name) body.appendChild(el('div', 'name', cue.name));
    const line = el('div', 'line');
    if (Array.isArray(cue.parts) && cue.parts.length > 0) {
        const parts = el('span', 'parts');
        cue.parts.forEach((p) => parts.appendChild(glyph(p, 'part')));
        if (cue.count > 1) parts.appendChild(el('span', 'count', `×${cue.count}`));
        line.appendChild(parts);
    }
    if (cue.text) line.appendChild(el('span', 'text', cue.text));
    body.appendChild(line);
    card.append(body, el('span', 'life'));
    return card;
}

// --- The react bar: state -------------------------------------------------------------

let state = { quick: [], favourites: [], recents: [], library: [], skinTone: 0, origin: null };
let groups = null;
let open = false;
/** 'compose', 'picker' or 'settings': what shows under the composer's field. */
let view = 'compose';
let picks = [];
let words = '';
let openedAt = null;
let query = '';

const origin = () => (state.origin && CLUB_ORIGINS.includes(state.origin) ? state.origin : null);

/** How to draw any part: the club's upload, or the site's Twemoji. */
function partOf(part) {
    const custom = state.library.find((item) => item.part === part);
    if (custom) return custom;
    const base = origin();
    if (part.startsWith('/images/reactions/'))
        return { part, src: base ? base + part : null, alt: 'Custom reaction' };
    return { part, src: base ? `${base}/emoji/${twemojiFile(part)}` : null, alt: part };
}

let names = null;
function nameOf(part) {
    const custom = state.library.find((item) => item.part === part);
    if (custom) return custom.alt || 'Custom reaction';
    if (!names && groups) {
        names = new Map();
        for (const group of groups) {
            for (const entry of group.emojis) {
                names.set(entry[0], entry[1]);
                entry[3]?.forEach((skin) => names.set(skin, entry[1]));
            }
        }
    }
    return names?.get(part) || part;
}

const withTone = (entry) =>
    state.skinTone > 0 && entry[3] ? entry[3][state.skinTone - 1] : entry[0];

const formatTime = (seconds) => {
    const whole = Math.max(0, Math.floor(seconds));
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

// --- The react bar: actions ------------------------------------------------------------

/**
 * Opening and closing change the frame's size, and the page draws the frame
 * a few frames out of step with what's drawn in it. So nothing shows while
 * the frame changes size: the old view goes, the frame is resized with
 * nothing in sight, and the new view comes in once the frame has its size.
 * While open, the frame keeps one size, and everything moves inside it.
 */
let transition = 0;

/** Calls `then` once this frame has been resized, or soon anyway. */
function afterResize(then) {
    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        window.removeEventListener('resize', onResize);
        clearTimeout(timer);
        // One more frame, so the resized frame has been drawn.
        requestAnimationFrame(() => then());
    };
    const onResize = () => finish();
    window.addEventListener('resize', onResize);
    const timer = setTimeout(finish, 220);
}

function setOpen(next) {
    if (open === next) return;
    const run = ++transition;
    const outgoing = barRoot.firstElementChild;
    const exit = outgoing
        ? animate(
              outgoing,
              [
                  { opacity: 1, transform: 'none' },
                  { opacity: 0, transform: 'scale(0.96)' },
              ],
              { duration: next ? 120 : 180, easing: EASE_IN, fill: 'forwards' }
          )
        : null;
    const swap = () => {
        if (run !== transition) return;
        open = next;
        toParent({ cc: 'watch-overlay-ui', type: open ? 'open' : 'close' });
        if (!open) {
            picks = [];
            words = '';
            view = 'compose';
            query = '';
            openedAt = null;
        }
        renderBar();
        const incoming = barRoot.firstElementChild;
        if (incoming) incoming.style.opacity = '0';
        reportSize();
        afterResize(() => {
            if (run !== transition || !incoming) return;
            incoming.style.opacity = '';
            enter(incoming);
        });
    };
    if (exit) exit.finished.then(swap, swap);
    else swap();
}

/** The pill or the composer, coming in. */
function enter(node) {
    if (node.classList.contains('pill')) {
        animate(
            node,
            [
                { opacity: 0, transform: 'scale(0.85)' },
                { opacity: 1, transform: 'none' },
            ],
            { duration: GLIDE.duration, easing: GLIDE.easing }
        );
        return;
    }
    const side = sideOf();
    animate(
        node,
        [
            {
                opacity: 0,
                transform: `translate(${side * 10}px, ${atTop() ? -8 : 8}px) scale(0.94)`,
                filter: 'blur(6px)',
            },
            { opacity: 1, transform: 'none', filter: 'blur(0)' },
        ],
        { duration: GLIDE.duration, easing: GLIDE.easing }
    );
}

function send(parts, text) {
    const line = (text || '').trim().slice(0, MAX_TEXT);
    if (parts.length === 0 && !line) return;
    toParent({
        cc: 'watch-overlay-ui',
        type: 'react',
        parts: parts.slice(0, MAX_PARTS),
        text: line || null,
    });
    setOpen(false);
}

function addPick(part) {
    if (picks.length >= MAX_PARTS) return;
    picks.push(part);
    renderChips(true);
}

/**
 * A drag handle. The page tracks the drag (the pointer soon leaves this
 * frame), moves the bar with it and snaps it to the nearest corner on release;
 * a press that doesn't move comes back as a click.
 */
let pressed = null;
function draggable(handle, onClick) {
    handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const button = event.target.closest('button');
        if (button && button !== handle) return;
        event.preventDefault();
        pressed = { handle, onClick };
        handle.setPointerCapture?.(event.pointerId);
        toParent({ cc: 'watch-overlay-ui', type: 'press', sx: event.screenX, sy: event.screenY });
    });
    handle.addEventListener('pointermove', (event) => {
        if (pressed?.handle !== handle) return;
        toParent({
            cc: 'watch-overlay-ui',
            type: 'press-move',
            sx: event.screenX,
            sy: event.screenY,
        });
    });
    const end = (event) => {
        if (pressed?.handle !== handle) return;
        toParent({
            cc: 'watch-overlay-ui',
            type: 'press-up',
            sx: event.screenX,
            sy: event.screenY,
        });
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    // Clicks are the page's to call: it knows whether the press became a drag.
    handle.addEventListener('click', (event) => event.preventDefault());
}

/** An emoji to tap (pick it) or hold (send it alone, now). */
function cell(part) {
    const shown = partOf(part);
    const button = el('button', 'cell');
    button.type = 'button';
    const label = nameOf(part);
    button.title = label;
    button.setAttribute('aria-label', label);
    button.appendChild(pictured(shown));
    let timer = 0;
    let held = false;
    const clear = () => {
        clearTimeout(timer);
        button.classList.remove('holding');
    };
    button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        held = false;
        button.classList.add('holding');
        timer = setTimeout(() => {
            held = true;
            button.classList.remove('holding');
            send([part], null);
        }, PRESS_MS);
    });
    button.addEventListener('pointerup', clear);
    button.addEventListener('pointerleave', clear);
    button.addEventListener('pointercancel', clear);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    button.addEventListener('click', () => {
        clear();
        if (held) {
            held = false;
            return;
        }
        addPick(part);
    });
    return button;
}

// --- The react bar: drawing -------------------------------------------------------------

let refs = {};

function renderBar() {
    barRoot.replaceChildren();
    refs = {};
    if (!open) {
        const pill = el('button', 'pill glass');
        pill.type = 'button';
        pill.title = 'React to this moment (Alt+R). Drag to put it anywhere.';
        pill.append(icon('smile'), el('span', '', 'React'), el('kbd', '', 'Alt R'));
        draggable(pill, () => setOpen(true));
        barRoot.appendChild(pill);
        return;
    }

    const composer = el('div', 'composer glass');
    composer.setAttribute('role', 'dialog');
    composer.setAttribute('aria-label', 'React to this moment');
    composer.style.transformOrigin = settings.corner.replace('-', ' ');

    const head = el('div', 'composer-head');
    head.title = 'Drag to move';
    const title = el('span', 'title', 'React');
    if (openedAt !== null) title.appendChild(el('span', 'time-chip', formatTime(openedAt)));
    refs.title = title;
    const tune = iconButton('tune', 'Position and size', () => {
        view = view === 'settings' ? 'compose' : 'settings';
        renderPanel(true);
    });
    refs.tune = tune;
    head.append(
        title,
        tune,
        iconButton('close', 'Close', () => setOpen(false))
    );
    draggable(head);

    const field = el('form', 'field');
    const chips = el('span', 'parts');
    chips.style.display = 'contents';
    refs.chips = chips;
    const input = el('input');
    input.placeholder = 'Pick emoji, or add a comment';
    input.maxLength = MAX_TEXT;
    input.value = words;
    input.setAttribute('aria-label', 'Add a comment');
    input.setAttribute('enterkeyhint', 'send');
    const sendButton = el('button', 'send');
    sendButton.type = 'submit';
    sendButton.setAttribute('aria-label', 'Send');
    sendButton.appendChild(icon('send'));
    refs.send = sendButton;
    input.addEventListener('input', () => {
        words = input.value;
        updateSend();
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !input.value && picks.length > 0) {
            picks.pop();
            renderChips(false);
        }
    });
    field.addEventListener('submit', (event) => {
        event.preventDefault();
        send(picks, words);
    });
    field.append(chips, input, sendButton);
    refs.input = input;

    const quick = el('div', 'quick');
    refs.quick = quick;
    const panel = el('div', 'panel');
    refs.panel = panel;

    composer.append(head, field, quick, panel);
    barRoot.appendChild(composer);

    renderChips(false);
    renderQuick();
    renderPanel(false);
    // Never scroll the frame to show it: the frame may not have grown yet.
    input.focus({ preventScroll: true });
}

function updateSend() {
    if (refs.send) refs.send.disabled = picks.length === 0 && !words.trim();
}

function renderChips(popLast) {
    if (!refs.chips) return;
    refs.chips.replaceChildren();
    picks.forEach((part, i) => {
        const chip = el('button', 'chip');
        chip.type = 'button';
        chip.title = `Remove ${nameOf(part)}`;
        chip.setAttribute('aria-label', `Remove ${nameOf(part)}`);
        chip.appendChild(pictured(partOf(part)));
        chip.addEventListener('click', () => {
            picks.splice(i, 1);
            renderChips(false);
            refs.input?.focus({ preventScroll: true });
        });
        refs.chips.appendChild(chip);
        if (popLast && i === picks.length - 1) {
            animate(
                chip,
                [
                    { transform: 'scale(0.2)', opacity: 0 },
                    { transform: 'none', opacity: 1 },
                ],
                {
                    duration: POP.duration,
                    easing: POP.easing,
                }
            );
        }
    });
    if (refs.input)
        refs.input.placeholder = picks.length ? 'Add a comment' : 'Pick emoji, or add a comment';
    updateSend();
}

function renderQuick() {
    if (!refs.quick) return;
    refs.quick.replaceChildren();
    state.quick.slice(0, 7).forEach((item) => refs.quick.appendChild(cell(item.part)));
    refs.quick.appendChild(el('span', 'spacer'));
    const all = iconButton('grid', 'All emoji', () => {
        view = view === 'picker' ? 'compose' : 'picker';
        renderPanel(true);
    });
    all.setAttribute('aria-pressed', String(view === 'picker'));
    refs.all = all;
    refs.quick.appendChild(all);
}

/** What shows under the quick row: nothing, the full picker, or the settings. */
function renderPanel(animated) {
    const panel = refs.panel;
    if (!panel) return;
    const from = panel.getBoundingClientRect().height;
    panel.replaceChildren();
    refs.all?.setAttribute('aria-pressed', String(view === 'picker'));
    refs.tune?.setAttribute('aria-pressed', String(view === 'settings'));
    if (view === 'picker') panel.appendChild(picker());
    else if (view === 'settings') panel.appendChild(settingsPanel());
    else panel.appendChild(el('div', 'hint', 'Tap to add · hold to send one now'));
    if (!animated) {
        reportSize();
        return;
    }
    const to = panel.getBoundingClientRect().height;
    // The frame is already as big as the panel can get, so this moves only
    // inside it.
    const growing = to > from;
    animate(panel, [{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 300,
        easing: EASE_OUT,
    });
    animate(
        panel.firstElementChild,
        [
            { opacity: 0, transform: `translateY(${growing ? -6 : 6}px)` },
            { opacity: 1, transform: 'none' },
        ],
        { duration: 260, easing: EASE_OUT, delay: growing ? 60 : 0, fill: 'backwards' }
    );
    if (view === 'picker') panel.querySelector('.search input')?.focus({ preventScroll: true });
}

function picker() {
    const wrap = el('div', 'picker');

    const search = el('label', 'search');
    const input = el('input');
    input.placeholder = 'Search all emoji';
    input.value = query;
    input.setAttribute('aria-label', 'Search emoji');
    search.append(icon('search'), input);

    const tabs = el('div', 'tabs');
    const scroller = el('div', 'scroller');

    const sections = [
        {
            key: 'favourites',
            label: 'Favourites',
            tab: icon('star'),
            parts: state.favourites.map((item) => item.part),
        },
        {
            key: 'recent',
            label: 'Recent',
            tab: icon('clock'),
            parts: state.recents.map((item) => item.part),
        },
        {
            key: 'club',
            label: 'The club’s',
            tab: icon('photo'),
            parts: state.library.map((item) => item.part),
        },
        ...(groups ?? []).map((group) => ({
            key: group.key,
            label: group.label,
            tab: glyph(partOf(GROUP_ICONS[group.key] ?? group.emojis[0]?.[0] ?? '')),
            parts: group.emojis.map(withTone),
        })),
    ].filter((section) => section.parts.length > 0);

    // Sections fill as they scroll near, so opening the picker doesn't load
    // every picture at once.
    const observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const grid = entry.target;
                observer.unobserve(grid);
                grid.style.minHeight = '';
                grid.replaceChildren(...grid._parts.map(cell));
            }
        },
        { root: scroller, rootMargin: '240px 0px' }
    );

    const tabButtons = new Map();
    const showAll = () => {
        scroller.replaceChildren();
        if (!groups) scroller.appendChild(el('div', 'empty', 'Loading every emoji…'));
        for (const section of sections) {
            const block = el('section');
            block.dataset.section = section.key;
            const grid = el('div', 'grid');
            grid._parts = section.parts;
            grid.style.minHeight = `${Math.ceil(section.parts.length / 8) * 2.35}rem`;
            block.append(el('div', 'section-head', section.label), grid);
            scroller.appendChild(block);
            observer.observe(grid);
        }
    };
    const showResults = () => {
        const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (text) => terms.every((term) => text.includes(term));
        const found = state.library
            .filter((item) => matches((item.alt || '').toLowerCase()))
            .map((item) => item.part);
        for (const group of groups ?? []) {
            for (const entry of group.emojis) {
                if (matches(`${entry[1]} ${entry[2]}`.toLowerCase())) found.push(withTone(entry));
                if (found.length >= 240) break;
            }
        }
        scroller.replaceChildren();
        if (found.length === 0) {
            scroller.appendChild(el('div', 'empty', 'Nothing matches that.'));
            return;
        }
        const grid = el('div', 'grid');
        grid.replaceChildren(...found.map(cell));
        scroller.appendChild(grid);
    };

    for (const section of sections) {
        const tab = el('button', 'tab');
        tab.type = 'button';
        tab.title = section.label;
        tab.setAttribute('aria-label', section.label);
        tab.appendChild(section.tab);
        tab.addEventListener('click', () => {
            if (query) {
                query = '';
                input.value = '';
                showAll();
            }
            const target = scroller.querySelector(`[data-section="${section.key}"]`);
            if (target)
                scroller.scrollTo({
                    top: target.offsetTop - scroller.offsetTop,
                    behavior: reduceMotion ? 'auto' : 'smooth',
                });
        });
        tabButtons.set(section.key, tab);
        tabs.appendChild(tab);
    }

    scroller.addEventListener(
        'scroll',
        () => {
            if (query) return;
            const top = scroller.scrollTop + scroller.offsetTop + 16;
            let current = sections[0]?.key;
            scroller.querySelectorAll('[data-section]').forEach((block) => {
                if (block.offsetTop <= top) current = block.dataset.section;
            });
            tabButtons.forEach((tab, key) => tab.classList.toggle('active', key === current));
        },
        { passive: true }
    );

    input.addEventListener('input', () => {
        query = input.value;
        if (query.trim()) showResults();
        else showAll();
    });

    wrap.append(search, tabs, scroller);
    if (query.trim()) showResults();
    else showAll();
    tabButtons.get(sections[0]?.key)?.classList.add('active');
    return wrap;
}

function settingsPanel() {
    const wrap = el('div', 'settings');

    const position = el('div');
    position.appendChild(el('div', 'setting-label', 'Snap to a corner'));
    const screen = el('div', 'screen');
    for (const corner of CORNERS) {
        const here = settings.corner === corner && settings.x === null && settings.y === null;
        const button = el('button', `corner${here ? ' on' : ''}`);
        button.type = 'button';
        button.dataset.corner = corner;
        const label = corner.replace('-', ' ');
        button.title = label;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-pressed', String(here));
        button.addEventListener('click', () => saveSettings({ corner, x: null, y: null }));
        screen.appendChild(button);
    }
    position.appendChild(screen);

    const size = el('div');
    size.appendChild(el('div', 'setting-label', 'Size'));
    const segmented = el('div', 'segmented');
    for (const [key, label] of [
        ['s', 'Small'],
        ['m', 'Medium'],
        ['l', 'Large'],
    ]) {
        const button = el('button', settings.size === key ? 'on' : '', label);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(settings.size === key));
        button.addEventListener('click', () => saveSettings({ size: key }));
        segmented.appendChild(button);
    }
    size.appendChild(segmented);

    const row = el('div', 'settings-row');
    row.append(position, size);
    wrap.append(
        row,
        el('div', 'hint', 'Or drag the React button (or this panel’s top) anywhere on the film.')
    );
    return wrap;
}

// The open frame is bigger than the composer; a press on its empty part is a
// press outside the composer.
document.addEventListener('pointerdown', (event) => {
    if (mode !== 'bar' || !open) return;
    if (!event.target.closest?.('.composer')) setOpen(false);
});

// --- Keys ------------------------------------------------------------------------------

document.addEventListener('keydown', (event) => {
    if (mode !== 'bar') return;
    if (event.altKey && event.code === 'KeyR') {
        event.preventDefault();
        setOpen(!open);
        return;
    }
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    if (view !== 'compose') {
        view = 'compose';
        renderPanel(true);
        refs.input?.focus({ preventScroll: true });
    } else {
        setOpen(false);
    }
});

// --- Messages from the page --------------------------------------------------------------

window.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.cc !== 'watch-overlay') return;
    if (mode === 'cards') {
        if (message.type === 'cue' && message.cue)
            enqueue(cueCard(message.cue), HOLD_MS, String(message.cue.key ?? ''));
        else if (message.type === 'status' && typeof message.text === 'string')
            enqueue(el('li', 'toast status', message.text), STATUS_MS, null);
        else if (message.type === 'prefetch' && Array.isArray(message.urls)) prefetch(message.urls);
        return;
    }
    switch (message.type) {
        case 'state':
            state = {
                quick: Array.isArray(message.quick) ? message.quick : [],
                favourites: Array.isArray(message.favourites) ? message.favourites : [],
                recents: Array.isArray(message.recents) ? message.recents : [],
                library: Array.isArray(message.library) ? message.library : [],
                skinTone: Number(message.skinTone) || 0,
                origin: typeof message.origin === 'string' ? message.origin : null,
            };
            if (open) renderQuick();
            else renderBar();
            prefetch(
                [...state.quick, ...state.favourites, ...state.recents, ...state.library].map(
                    (item) => item.src
                )
            );
            break;
        case 'emoji':
            groups = Array.isArray(message.groups) ? message.groups : null;
            names = null;
            // The first pages of the picker, ahead of its first opening.
            if (groups && origin()) {
                prefetch(
                    groups
                        .slice(0, 2)
                        .flatMap((group) => group.emojis)
                        .map((entry) => partOf(withTone(entry)).src)
                );
            }
            if (open && view === 'picker') renderPanel(false);
            break;
        case 'opened':
            openedAt = typeof message.t === 'number' ? message.t : null;
            if (refs.title && openedAt !== null && !refs.title.querySelector('.time-chip'))
                refs.title.appendChild(el('span', 'time-chip', formatTime(openedAt)));
            break;
        case 'toggle':
            setOpen(!open);
            break;
        case 'close':
            setOpen(false);
            break;
        case 'press-end': {
            const done = pressed;
            pressed = null;
            document
                .querySelectorAll('.dragging')
                .forEach((node) => node.classList.remove('dragging'));
            if (message.click) done?.onClick?.();
            break;
        }
        case 'press-drag':
            pressed?.handle.classList.add('dragging');
            break;
        default:
            break;
    }
});

if (mode === 'bar') renderBar();
reportSize();
