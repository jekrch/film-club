/**
 * The relay between a watch-along tab on the club's site and the streaming
 * tabs with a film in them.
 *
 * Every frame that holds a playing <video> connects a `cc-video` port and
 * reports the film's time whenever it changes course (play, pause, seek,
 * buffering) and every few seconds besides. A watch-along tab connects a
 * `cc-club` port through bridge.js, asks which films are playing, and links to
 * one: from then on it gets that film's time, and the film's frame gets the
 * club's reactions to show over the picture.
 *
 * A watch-along tab can also ask for the film to be opened at a time: a new
 * tab on the film's page, which is linked and moved there as soon as the film
 * itself plays in it (see "Opening the film" below).
 *
 * Little is kept: if the browser stops this worker the ports drop, both ends
 * reconnect, and the watch-along tab, which remembers what it linked, links
 * again. Only a film still to be opened is kept, in session storage, since
 * the member may take a while to sign in and press play.
 */

/** Where reaction pictures and faces may come from: the club's own site. */
const CLUB_ORIGINS = [
    'https://www.criterionclub.org',
    'https://criterionclub.org',
    'http://localhost:5173',
    'http://localhost:4173',
];

/** The most reactions one watch-along hands a film, and the longest line. */
const MAX_CUES = 5000;
const MAX_TEXT = 280;

/** `tabId:frameId` → { port, tabId, frameId, state } */
const videos = new Map();
/** Port → { origin, tabId, link: key | null, cues: [] } */
const clubs = new Map();

const keyOf = (sender) => `${sender.tab?.id ?? -1}:${sender.frameId ?? 0}`;

const safePost = (port, message) => {
    try {
        port.postMessage(message);
    } catch {
        // The other end has gone; its disconnect handler tidies up.
    }
};

const hostOf = (url) => {
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return '';
    }
};

/** A URL on the club's site, or null: nothing else is drawn over a film. */
function clubUrl(value, origin) {
    if (typeof value !== 'string') return null;
    try {
        const url = new URL(value, origin);
        return url.origin === origin ? url.href : null;
    } catch {
        return null;
    }
}

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/** What a watch-along tab sends, cut down to what the overlay draws. */
function cleanCues(items, origin) {
    if (!Array.isArray(items)) return [];
    const cues = [];
    for (const item of items.slice(0, MAX_CUES)) {
        if (!item || typeof item !== 'object' || !finite(item.at)) continue;
        const parts = Array.isArray(item.parts)
            ? item.parts
                  .slice(0, 12)
                  .map((part) => ({
                      src: clubUrl(part?.src, origin),
                      alt: typeof part?.alt === 'string' ? part.alt.slice(0, 40) : '',
                  }))
                  .filter((part) => part.src || part.alt)
            : [];
        const text = typeof item.text === 'string' ? item.text.slice(0, MAX_TEXT) : null;
        if (parts.length === 0 && !text) continue;
        cues.push({
            key: String(item.key ?? cues.length).slice(0, 80),
            at: item.at,
            name: typeof item.name === 'string' ? item.name.slice(0, 60) : '',
            avatar: clubUrl(item.avatar, origin),
            tint: /^\d{1,3}, \d{1,3}, \d{1,3}$/.test(item.tint ?? '') ? item.tint : '255, 255, 255',
            count: finite(item.count) ? Math.min(item.count, 999) : 1,
            own: item.own === true,
            parts,
            text,
        });
    }
    return cues;
}

/** Reactions for the react bar: each a part the watch-along accepts, and how to draw it. */
function cleanQuick(items, origin, max = 8) {
    if (!Array.isArray(items)) return [];
    return items
        .slice(0, max)
        .filter((item) => typeof item?.part === 'string' && item.part.length <= 200)
        .map((item) => ({
            part: item.part,
            src: clubUrl(item.src, origin),
            alt: typeof item.alt === 'string' ? item.alt.slice(0, 40) : '',
        }));
}

/** The picker's emoji, as the watch-along's own list gives them. */
function cleanEmoji(groups) {
    if (!Array.isArray(groups)) return null;
    const out = [];
    for (const group of groups.slice(0, 20)) {
        if (typeof group?.key !== 'string' || !Array.isArray(group.emojis)) continue;
        out.push({
            key: group.key.slice(0, 40),
            label: typeof group.label === 'string' ? group.label.slice(0, 60) : group.key,
            emojis: group.emojis
                .slice(0, 1000)
                .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string')
                .map((entry) => {
                    const clean = [
                        entry[0].slice(0, 32),
                        typeof entry[1] === 'string' ? entry[1].slice(0, 80) : '',
                        typeof entry[2] === 'string' ? entry[2].slice(0, 200) : '',
                    ];
                    if (Array.isArray(entry[3])) {
                        clean.push(
                            entry[3]
                                .slice(0, 5)
                                .filter((skin) => typeof skin === 'string')
                                .map((skin) => skin.slice(0, 32))
                        );
                    }
                    return clean;
                }),
        });
    }
    return out;
}

/** Every part a reaction over the film may hold, for this watch-along. */
function allowedParts(club) {
    const allowed = new Set();
    for (const list of [club.quick, club.favourites, club.recents, club.library]) {
        list.forEach((item) => allowed.add(item.part));
    }
    for (const group of club.emoji ?? []) {
        for (const entry of group.emojis) {
            allowed.add(entry[0]);
            entry[3]?.forEach((skin) => allowed.add(skin));
        }
    }
    return allowed;
}

function clubsLinkedTo(key) {
    return [...clubs.entries()].filter(([, club]) => club.link === key);
}

/** Tells a film's frame what to show: the linked club's reactions, or nothing. */
function sendCues(key) {
    const video = videos.get(key);
    if (!video) return;
    const linked = clubsLinkedTo(key);
    const club = linked[linked.length - 1]?.[1];
    safePost(video.port, {
        type: 'cues',
        linked: Boolean(club),
        cues: club ? club.cues : [],
        quick: club ? club.quick : [],
        favourites: club ? club.favourites : [],
        recents: club ? club.recents : [],
        library: club ? club.library : [],
        skinTone: club ? club.skinTone : 0,
        origin: club ? club.origin : null,
        canReact: club ? club.canReact : false,
        stampAt: club ? club.stampAt : 'open',
    });
}

/** The picker's emoji, to a film's frame: big, so sent once a link is made, not with every change. */
function sendEmoji(key) {
    const video = videos.get(key);
    if (!video) return;
    const linked = clubsLinkedTo(key);
    const club = linked[linked.length - 1]?.[1];
    if (club?.emoji) safePost(video.port, { type: 'emoji', groups: club.emoji });
}

async function listSources(club) {
    const sources = [];
    for (const [key, video] of videos) {
        if (video.tabId === club.tabId || !video.state) continue;
        let tab = null;
        try {
            tab = await chrome.tabs.get(video.tabId);
        } catch {
            continue;
        }
        sources.push({
            key,
            title: tab.title || hostOf(tab.url ?? ''),
            host: hostOf(video.frameUrl || tab.url || ''),
            t: video.state.t,
            playing: video.state.playing,
            wall: video.state.wall,
            duration: video.state.duration,
            audible: Boolean(tab.audible),
        });
    }
    // The film most likely meant: playing, then the longest.
    sources.sort(
        (a, b) => Number(b.playing) - Number(a.playing) || (b.duration ?? 0) - (a.duration ?? 0)
    );
    return sources;
}

/** A reaction made over the film, for the watch-along linked to it. */
function onReact(key, message) {
    const linked = clubsLinkedTo(key);
    const [clubPort, club] = linked[linked.length - 1] ?? [];
    if (!clubPort || !club.canReact || !finite(message.t)) return;
    const allowed = allowedParts(club);
    const parts = Array.isArray(message.parts)
        ? message.parts.filter((part) => allowed.has(part)).slice(0, 12)
        : [];
    const text = typeof message.text === 'string' ? message.text.trim().slice(0, MAX_TEXT) : '';
    if (parts.length === 0 && !text) return;
    safePost(clubPort, { type: 'react', key, t: message.t, parts, text: text || null });
}

// --- Opening the film -----------------------------------------------------------
//
// A watch-along asks to open the film at a time: a timecode tapped with no
// film linked, or a shared link to a moment. The film's page opens in a new
// tab, and the jump waits there. The member may have to sign in, or press
// play (players rarely start themselves in a tab nobody clicked). Once a video
// long enough to be the film plays anywhere in that tab (trailers and previews
// are too short), it's moved to the time and then linked, so the watch-along
// hears the film's time only once it's there.

/** How long a film may take to start in its new tab before the jump is dropped. */
const OPEN_TTL_MS = 3 * 3600 * 1000;
/** Tries at the jump: a film that's just started may still be fetching. */
const OPEN_TRIES = 2;

/** The opened tab's id → { clubTabId, t, minDuration, at, allowPaused, key, tries } */
const opens = new Map();

const restored = chrome.storage.session
    .get('opens')
    .then(({ opens: saved }) => {
        for (const [tabId, open] of Object.entries(saved ?? {})) {
            if (!opens.has(Number(tabId))) opens.set(Number(tabId), { ...open, key: null });
        }
    })
    .catch(() => undefined);

function saveOpens() {
    const out = {};
    for (const [tabId, open] of opens) {
        out[tabId] = {
            clubTabId: open.clubTabId,
            t: open.t,
            minDuration: open.minDuration,
            at: open.at,
            allowPaused: open.allowPaused,
            tries: 0,
        };
    }
    chrome.storage.session.set({ opens: out }).catch(() => undefined);
}

function dropOpen(tabId, reason) {
    const open = opens.get(tabId);
    if (!open) return;
    opens.delete(tabId);
    saveOpens();
    if (reason) {
        for (const [clubPort, club] of clubs) {
            if (club.tabId === open.clubTabId) safePost(clubPort, { type: 'open-ended', reason });
        }
    }
}

/** The streaming sites video.js runs on, from the manifest, so the two lists can't drift. */
const STREAM_PATTERNS = (chrome.runtime.getManifest().content_scripts ?? [])
    .filter((script) => script.js?.includes('video.js'))
    .flatMap((script) => script.matches ?? []);

function matchesPattern(url, pattern) {
    const match = /^(\*|https?):\/\/([^/]+)\//.exec(pattern);
    if (!match) return false;
    const [, scheme, host] = match;
    if (scheme !== '*' && `${scheme}:` !== url.protocol) return false;
    if (host.startsWith('*.')) {
        const base = host.slice(2);
        return url.hostname === base || url.hostname.endsWith(`.${base}`);
    }
    // A pattern with a port (`localhost:5173`) matches that port only.
    return host.includes(':') ? url.host === host : url.hostname === host;
}

/** The film's page, if it's a page on a site the extension works on. */
function streamPage(value) {
    if (typeof value !== 'string' || value.length > 2000) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
        return STREAM_PATTERNS.some((pattern) => matchesPattern(url, pattern)) ? url : null;
    } catch {
        return null;
    }
}

/**
 * The same film's page: the same site, ending in the same id or slug. Sites
 * redirect, so not the whole path: the Criterion Channel sends
 * `/videos/<slug>` on to `/films/<id>/<slug>`.
 */
function samePage(a, b) {
    if (a.hostname.replace(/^www\./, '') !== b.hostname.replace(/^www\./, '')) return false;
    const last = (url) => url.pathname.split('/').filter(Boolean).pop() ?? '';
    return last(a).length >= 3 && last(a) === last(b);
}

async function focusTab(tabId) {
    try {
        const tab = await chrome.tabs.update(tabId, { active: true });
        if (tab?.windowId !== undefined)
            await chrome.windows.update(tab.windowId, { focused: true });
    } catch {
        // The tab has gone.
    }
}

async function tabExists(tabId) {
    try {
        await chrome.tabs.get(tabId);
        return true;
    } catch {
        return false;
    }
}

/** A tab already showing the film's own page with the film loaded in it, or null. */
async function openFilmTab(club, url, minDuration) {
    for (const video of videos.values()) {
        if (video.tabId === club.tabId || !video.state) continue;
        if ((video.state.duration ?? 0) < minDuration) continue;
        try {
            const tab = await chrome.tabs.get(video.tabId);
            if (tab.url && samePage(new URL(tab.url), url)) return video.tabId;
        } catch {
            // Gone.
        }
    }
    return null;
}

/** A film's frame has news: if its tab is waiting to be opened at a time, maybe that's now. */
async function maybeArrive(key, video) {
    await restored;
    const open = opens.get(video.tabId);
    const state = video.state;
    if (!open || open.key || !state) return;
    if (Date.now() - open.at > OPEN_TTL_MS) {
        dropOpen(video.tabId, 'expired');
        return;
    }
    if (!state.playing && !open.allowPaused) return;
    if (state.duration === null || state.duration < open.minDuration) return;
    open.key = key;
    open.tries += 1;
    safePost(video.port, { type: 'seek', t: open.t });
}

/** The jump in an opened tab has landed (or not): link the film to the watch-along. */
function arrived(key, video, ok, t) {
    const open = opens.get(video.tabId);
    if (!open || open.key !== key) return false;
    if (!ok && open.tries < OPEN_TRIES) {
        open.key = null;
        setTimeout(() => void maybeArrive(key, video), 1500);
        return true;
    }
    opens.delete(video.tabId);
    saveOpens();
    const entry = [...clubs.entries()].find(([, club]) => club.tabId === open.clubTabId);
    if (!entry) return false;
    const [clubPort, club] = entry;
    if (club.link && club.link !== key) {
        const previous = club.link;
        club.link = null;
        sendCues(previous);
    }
    club.link = key;
    void chrome.tabs
        .get(video.tabId)
        .catch(() => null)
        .then((tab) => {
            safePost(clubPort, {
                type: 'opened',
                key,
                title: tab?.title || hostOf(tab?.url ?? ''),
                host: hostOf(video.frameUrl || tab?.url || ''),
            });
            if (video.state) safePost(clubPort, { type: 'state', key, ...video.state });
            safePost(clubPort, { type: 'seek-result', key, ok, t });
            sendCues(key);
            sendEmoji(key);
        });
    return true;
}

/** A watch-along asks for its film at `t`: in the tab already showing it, or a new one. */
async function openFilm(clubPort, club, message) {
    await restored;
    const url = streamPage(message.url);
    if (!url || !finite(message.t) || message.t < 0) {
        safePost(clubPort, { type: 'open-ended', reason: 'unsupported' });
        return;
    }
    const t = Math.min(message.t, 6 * 3600);
    const minDuration = finite(message.minDuration)
        ? Math.max(60, Math.min(message.minDuration, 3600))
        : 1200;
    const host = hostOf(url.href);

    // Asked again while the film is still on its way: a new time, same tab.
    for (const [tabId, open] of opens) {
        if (open.clubTabId !== club.tabId) continue;
        if (await tabExists(tabId)) {
            open.t = t;
            open.at = Date.now();
            saveOpens();
            safePost(clubPort, { type: 'opening', host, t });
            await focusTab(tabId);
            return;
        }
        opens.delete(tabId);
    }

    // The film is open already, just not linked.
    const existing = await openFilmTab(club, url, minDuration);
    if (existing !== null) {
        opens.set(existing, {
            clubTabId: club.tabId,
            t,
            minDuration,
            at: Date.now(),
            allowPaused: true,
            key: null,
            tries: 0,
        });
        saveOpens();
        safePost(clubPort, { type: 'opening', host, t });
        await focusTab(existing);
        for (const [key, video] of videos) {
            if (video.tabId === existing) void maybeArrive(key, video);
        }
        return;
    }

    let tab = null;
    try {
        tab = await chrome.tabs.create({ url: url.href, active: true, openerTabId: club.tabId });
    } catch {
        try {
            tab = await chrome.tabs.create({ url: url.href, active: true });
        } catch {
            safePost(clubPort, { type: 'open-ended', reason: 'failed' });
            return;
        }
    }
    opens.set(tab.id, {
        clubTabId: club.tabId,
        t,
        minDuration,
        at: Date.now(),
        allowPaused: false,
        key: null,
        tries: 0,
    });
    saveOpens();
    safePost(clubPort, { type: 'opening', host, t });
    if (tab.windowId !== undefined) {
        chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
    }
}

chrome.tabs.onRemoved.addListener((tabId) => {
    void restored.then(() => dropOpen(tabId, 'closed'));
});

function onVideo(port) {
    const sender = port.sender ?? {};
    if (!sender.tab) return;
    const key = keyOf(sender);
    const video = {
        port,
        tabId: sender.tab.id,
        frameId: sender.frameId ?? 0,
        frameUrl: sender.url ?? '',
        state: null,
    };
    videos.set(key, video);

    port.onMessage.addListener((message) => {
        if (message?.type === 'react') {
            onReact(key, message);
            return;
        }
        if (message?.type === 'seek-result') {
            const t = finite(message.t) ? message.t : 0;
            if (arrived(key, video, message.ok === true, t)) return;
            for (const [clubPort] of clubsLinkedTo(key)) {
                safePost(clubPort, {
                    type: 'seek-result',
                    key,
                    ok: message.ok === true,
                    t,
                });
            }
            return;
        }
        if (message?.type !== 'state') return;
        if (!finite(message.t) || !finite(message.wall)) return;
        video.state = {
            t: message.t,
            playing: Boolean(message.playing),
            rate: finite(message.rate) ? message.rate : 1,
            wall: message.wall,
            duration: finite(message.duration) ? message.duration : null,
        };
        for (const [clubPort] of clubsLinkedTo(key)) {
            safePost(clubPort, { type: 'state', key, ...video.state });
        }
        void maybeArrive(key, video);
    });
    port.onDisconnect.addListener(() => {
        if (videos.get(key)?.port !== port) return;
        videos.delete(key);
        const open = opens.get(video.tabId);
        if (open?.key === key) open.key = null;
        for (const [clubPort] of clubsLinkedTo(key)) safePost(clubPort, { type: 'lost', key });
    });

    // A frame coming back (a reload, or this worker restarting) picks up its link.
    if (clubsLinkedTo(key).length > 0) {
        sendCues(key);
        sendEmoji(key);
    }
}

function onClub(port) {
    const sender = port.sender ?? {};
    let origin = '';
    try {
        origin = new URL(sender.url ?? '').origin;
    } catch {
        // Unknown: refused below.
    }
    if (!CLUB_ORIGINS.includes(origin) || !sender.tab) {
        port.disconnect();
        return;
    }
    const club = {
        origin,
        tabId: sender.tab.id,
        link: null,
        cues: [],
        quick: [],
        favourites: [],
        recents: [],
        library: [],
        skinTone: 0,
        emoji: null,
        canReact: false,
        stampAt: 'open',
    };
    clubs.set(port, club);

    const unlink = () => {
        const previous = club.link;
        club.link = null;
        if (previous) sendCues(previous);
    };

    port.onMessage.addListener(async (message) => {
        switch (message?.type) {
            case 'list':
                safePost(port, { type: 'sources', sources: await listSources(club) });
                break;
            case 'link': {
                if (typeof message.key !== 'string') return;
                if (club.link && club.link !== message.key) unlink();
                club.link = message.key;
                const video = videos.get(message.key);
                if (video?.state)
                    safePost(port, { type: 'state', key: message.key, ...video.state });
                else safePost(port, { type: 'lost', key: message.key });
                sendCues(message.key);
                sendEmoji(message.key);
                break;
            }
            case 'unlink':
                unlink();
                break;
            case 'emoji':
                club.emoji = cleanEmoji(message.groups);
                if (club.link) sendEmoji(club.link);
                break;
            case 'cues':
                club.cues = cleanCues(message.cues, origin);
                club.quick = cleanQuick(message.quick, origin);
                club.favourites = cleanQuick(message.favourites, origin, 200);
                club.recents = cleanQuick(message.recents, origin, 200);
                club.library = cleanQuick(message.library, origin, 500);
                club.skinTone =
                    Number.isInteger(message.skinTone) &&
                    message.skinTone >= 0 &&
                    message.skinTone <= 5
                        ? message.skinTone
                        : 0;
                club.canReact = message.canReact === true;
                club.stampAt = message.stampAt === 'send' ? 'send' : 'open';
                if (club.link) sendCues(club.link);
                break;
            case 'seek': {
                const video = club.link ? videos.get(club.link) : null;
                if (!video || !finite(message.t) || message.t < 0) return;
                safePost(video.port, { type: 'seek', t: Math.min(message.t, 6 * 3600) });
                break;
            }
            case 'focus': {
                const video = club.link ? videos.get(club.link) : null;
                if (video) {
                    await focusTab(video.tabId);
                    return;
                }
                // No film linked yet: the tab it's opening in, if any.
                await restored;
                for (const [tabId, open] of opens) {
                    if (open.clubTabId === club.tabId) await focusTab(tabId);
                }
                break;
            }
            case 'open':
                await openFilm(port, club, message);
                break;
            case 'cancel-open':
                await restored;
                for (const [tabId, open] of [...opens]) {
                    if (open.clubTabId === club.tabId) dropOpen(tabId, null);
                }
                break;
            default:
                break;
        }
    });
    port.onDisconnect.addListener(() => {
        clubs.delete(port);
        if (club.link) sendCues(club.link);
    });
}

chrome.runtime.onConnect.addListener((port) => {
    if (port.name === 'cc-video') onVideo(port);
    else if (port.name === 'cc-club') onClub(port);
});
