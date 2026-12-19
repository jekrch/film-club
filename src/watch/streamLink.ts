/**
 * The watch-along's side of the browser extension (`extension/` at the repo's
 * root). With it installed, a member watching on a streaming site in the same
 * browser can link the watch-along to that tab: the clock then follows the
 * film's own time, and the club's reactions appear over the picture.
 *
 * The page talks to the extension through its content script with
 * `window.postMessage`: messages out are tagged `cc: 'watch-page'`, messages
 * in `cc: 'watch-ext'`. The extension keeps nothing, so this page is what
 * remembers the link, and links again whenever the extension says hello.
 *
 * With no film linked, the page can also ask the extension to open the film at
 * a time (`open`): the film's page opens in a new tab, and once the film plays
 * there the extension moves it to the time and links it (`opened`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { partLabel, memberTint } from '../components/watch/primitives';
import { twemojiFile } from '../components/responses/reactions';
import { getMemberImage } from '../types/team';
import { isImagePart, type CustomReaction } from '../types/watchAlong';
import type { FeedItem } from './cues';
import { loadEmojiData } from './emojiCatalog';

/** A tab (or a frame in one) with a film in it. */
export interface StreamSource {
    key: string;
    title: string;
    host: string;
    t: number;
    playing: boolean;
    wall: number;
    duration: number | null;
    audible: boolean;
}

/** Where the film is: `t` seconds into it at `wall`, running or not. */
export interface StreamState {
    t: number;
    playing: boolean;
    rate: number;
    wall: number;
    duration: number | null;
}

/** A club reaction as the overlay draws it: every address absolute, on this site. */
export interface OverlayCue {
    key: string;
    at: number;
    name: string;
    avatar: string;
    tint: string;
    count: number;
    /** The viewer's own, drawn lighter and named "You". */
    own: boolean;
    parts: { src: string; alt: string }[];
    text: string | null;
}

/** One of the react bar's quick reactions over the film. */
export interface OverlayQuick {
    part: string;
    src: string;
    alt: string;
}

/** Everything the film's tab is told: what to show, and what the react bar offers. */
export interface OverlayPayload {
    cues: OverlayCue[];
    /** The row under the composer: favourites, then recents to fill. */
    quick: OverlayQuick[];
    /** The picker's own sections. */
    favourites: OverlayQuick[];
    recents: OverlayQuick[];
    /** The club's uploaded reactions. */
    library: OverlayQuick[];
    /** 0 for none, 1–5 light to dark. */
    skinTone: number;
    /** False when the viewer can't record (not signed in) or another tab holds the draft. */
    canReact: boolean;
    stampAt: 'open' | 'send';
}

/** A reaction made over the film: `t` is the film's own time when it was made. */
export interface StreamReaction {
    t: number;
    parts: string[];
    text: string | null;
}

interface LinkedSource {
    key: string;
    title: string;
    host: string;
}

type ExtMessage =
    | { type: 'hello'; version: string; reconnected?: boolean }
    | { type: 'gone' }
    | { type: 'sources'; sources: StreamSource[] }
    | ({ type: 'state'; key: string } & StreamState)
    | { type: 'lost'; key: string }
    | ({ type: 'react'; key: string } & StreamReaction)
    | { type: 'seek-result'; key: string; ok: boolean; t: number }
    | { type: 'opening'; host: string; t: number }
    | ({ type: 'opened' } & LinkedSource)
    | { type: 'open-ended'; reason: 'closed' | 'expired' | 'unsupported' | 'failed' };

/** A film on its way: its page opened in a new tab, waiting for the film to play there. */
export interface OpeningFilm {
    host: string;
    t: number;
}

/** Why opening the film stopped short, for a line on the page. */
export type OpenProblem = 'unsupported' | 'failed' | null;

/**
 * The shortest video in the opened tab that can be the film, not its trailer
 * or a preview: most of the film's runtime, and never more than 20 minutes.
 */
export const minFilmDuration = (runtime: number | null): number =>
    runtime && runtime > 0 ? Math.min(20 * 60, Math.round(runtime * 0.7)) : 20 * 60;

const PAGE_TAG = 'watch-page';
/** How long a film may be lost before it counts as gone: longer than a reload. */
const GONE_AFTER_MS = 3000;
const EXT_TAG = 'watch-ext';

const storageKey = (imdbID: string) => `cc.watch.link.${imdbID}`;

function readLink(imdbID: string): LinkedSource | null {
    try {
        const text = sessionStorage.getItem(storageKey(imdbID));
        const value = text ? (JSON.parse(text) as LinkedSource) : null;
        return value && typeof value.key === 'string' ? value : null;
    } catch {
        return null;
    }
}

function writeLink(imdbID: string, link: LinkedSource | null): void {
    try {
        if (link) sessionStorage.setItem(storageKey(imdbID), JSON.stringify(link));
        else sessionStorage.removeItem(storageKey(imdbID));
    } catch {
        // Not kept across a reload, then; the link still works.
    }
}

const absolute = (path: string): string => new URL(path, window.location.href).href;

/** How the overlay draws one part: the site's Twemoji, or the uploaded picture. */
export const overlayPart = (
    part: string,
    library: CustomReaction[]
): { part: string; src: string; alt: string } =>
    isImagePart(part)
        ? { part, src: absolute(part), alt: partLabel(part, library) }
        : { part, src: absolute(`/emoji/${twemojiFile(part)}`), alt: part };

/** Every reaction on the viewer's player, the club's and their own, as the overlay draws it. */
export function overlayCuesFrom(feed: FeedItem[], library: CustomReaction[]): OverlayCue[] {
    return feed.map((item) => ({
        key: item.key,
        at: item.at,
        name: item.own ? 'You' : item.members.join(', '),
        avatar: absolute(getMemberImage(item.members[0])),
        tint: memberTint(item.members[0]),
        count: item.cue.count ?? 1,
        own: item.own,
        parts: item.cue.parts.map((part) => {
            const { src, alt } = overlayPart(part, library);
            return { src, alt };
        }),
        text: item.cue.text,
    }));
}

const post = (message: Record<string, unknown>): void =>
    window.postMessage({ cc: PAGE_TAG, ...message }, window.location.origin);

/** The full emoji list, for the react bar's picker: sent once a film is linked. */
const sendEmoji = (): void => {
    void loadEmojiData()
        .then((data) => post({ type: 'emoji', groups: data.groups }))
        .catch(() => undefined);
};

/**
 * Whether the extension is here, the films it can see, and the link to one of
 * them. `onState` hears the linked film's time each time it's reported, and
 * `onReact` each reaction the viewer makes from the react bar over the film.
 */
export function useStreamLink(
    imdbID: string,
    overlay: OverlayPayload,
    onState: (state: StreamState) => void,
    onReact: (reaction: StreamReaction) => void
) {
    const [installed, setInstalled] = useState(false);
    const [sources, setSources] = useState<StreamSource[] | null>(null);
    const [link, setLink] = useState<LinkedSource | null>(() => readLink(imdbID));
    const [last, setLast] = useState<StreamState | null>(null);
    const [lost, setLost] = useState(false);
    /** Lost for longer than a reload takes: the tab has closed, or moved on. */
    const [gone, setGone] = useState(false);
    const lastRef = useRef<StreamState | null>(null);
    /** A jump the film's site wouldn't make, to say where to go by hand. */
    const [missedSeek, setMissedSeek] = useState<{ t: number; id: number } | null>(null);
    const [opening, setOpening] = useState<OpeningFilm | null>(null);
    const [openProblem, setOpenProblem] = useState<OpenProblem>(null);

    const linkRef = useRef(link);
    linkRef.current = link;
    const overlayRef = useRef(overlay);
    overlayRef.current = overlay;
    const onStateRef = useRef(onState);
    onStateRef.current = onState;
    const onReactRef = useRef(onReact);
    onReactRef.current = onReact;

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            const data = event.data as ({ cc?: string } & ExtMessage) | null;
            if (!data || data.cc !== EXT_TAG) return;
            switch (data.type) {
                case 'hello':
                    setInstalled(true);
                    if (linkRef.current) {
                        // Cues first, so the film has them the moment it's linked.
                        post({ type: 'cues', ...overlayRef.current });
                        post({ type: 'link', key: linkRef.current.key });
                        sendEmoji();
                    }
                    break;
                case 'gone':
                    setInstalled(false);
                    break;
                case 'sources':
                    setSources(Array.isArray(data.sources) ? data.sources : []);
                    break;
                case 'state':
                    if (data.key !== linkRef.current?.key) return;
                    {
                        const state: StreamState = {
                            t: data.t,
                            playing: data.playing,
                            rate: data.rate,
                            wall: data.wall,
                            duration: data.duration,
                        };
                        setLost(false);
                        setLast(state);
                        lastRef.current = state;
                        onStateRef.current(state);
                    }
                    break;
                case 'lost':
                    if (data.key !== linkRef.current?.key) return;
                    setLost(true);
                    {
                        // The film can't be playing where nobody can see it: the
                        // clock stops where the film was, rather than running on.
                        const previous = lastRef.current;
                        if (previous?.playing) {
                            const at = Date.now();
                            const stopped: StreamState = {
                                ...previous,
                                t:
                                    previous.t +
                                    ((at - previous.wall) / 1000) * (previous.rate || 1),
                                playing: false,
                                wall: at,
                            };
                            lastRef.current = stopped;
                            setLast(stopped);
                            onStateRef.current(stopped);
                        }
                    }
                    break;
                case 'seek-result':
                    if (data.key !== linkRef.current?.key) return;
                    if (data.ok) setMissedSeek(null);
                    else if (typeof data.t === 'number')
                        setMissedSeek({ t: data.t, id: Date.now() });
                    break;
                case 'opening':
                    setOpenProblem(null);
                    setOpening({ host: String(data.host ?? ''), t: Number(data.t) || 0 });
                    break;
                case 'opened':
                    if (typeof data.key !== 'string') return;
                    adoptRef.current({
                        key: data.key,
                        title: String(data.title ?? ''),
                        host: String(data.host ?? ''),
                    });
                    setOpening(null);
                    break;
                case 'open-ended':
                    setOpening(null);
                    if (data.reason === 'unsupported' || data.reason === 'failed')
                        setOpenProblem(data.reason);
                    break;
                case 'react':
                    if (data.key !== linkRef.current?.key) return;
                    if (typeof data.t !== 'number' || !Array.isArray(data.parts)) return;
                    onReactRef.current({
                        t: data.t,
                        parts: data.parts.filter((part) => typeof part === 'string'),
                        text: typeof data.text === 'string' ? data.text : null,
                    });
                    break;
                default:
                    break;
            }
        };
        window.addEventListener('message', onMessage);
        post({ type: 'hello' });
        return () => window.removeEventListener('message', onMessage);
    }, []);

    // The film always has the latest reactions: the viewer's own as they make
    // them, new tracks arriving, a member hidden or a start mark moved.
    const linkedKey = link?.key ?? null;
    useEffect(() => {
        if (installed && linkedKey) post({ type: 'cues', ...overlay });
    }, [installed, linkedKey, overlay]);

    const refresh = useCallback(() => post({ type: 'list' }), []);

    /** Takes `next` as the linked film, here and in the extension. */
    const adopt = useCallback(
        (next: LinkedSource) => {
            setLink(next);
            linkRef.current = next;
            writeLink(imdbID, next);
            setLost(false);
            setLast(null);
            lastRef.current = null;
            setOpening(null);
            post({ type: 'cues', ...overlayRef.current });
            post({ type: 'link', key: next.key });
            sendEmoji();
        },
        [imdbID]
    );
    const adoptRef = useRef(adopt);
    adoptRef.current = adopt;

    const connect = useCallback(
        (source: StreamSource) => {
            post({ type: 'cancel-open' });
            adopt({ key: source.key, title: source.title, host: source.host });
        },
        [adopt]
    );

    /**
     * Opens the film's page (`url`) in a new tab, to be moved to `t` seconds
     * and linked once the film plays there. Asked again while it's on its way,
     * the same tab takes the new time.
     */
    const open = useCallback((url: string, t: number, minDuration: number) => {
        setOpenProblem(null);
        post({ type: 'open', url, t: Math.max(0, t), minDuration });
    }, []);

    const cancelOpen = useCallback(() => {
        post({ type: 'cancel-open' });
        setOpening(null);
    }, []);

    const unlink = useCallback(() => {
        post({ type: 'unlink' });
        setLink(null);
        linkRef.current = null;
        writeLink(imdbID, null);
        setLost(false);
        setLast(null);
        lastRef.current = null;
    }, [imdbID]);

    /** Brings the film's tab to the front. */
    const focus = useCallback(() => post({ type: 'focus' }), []);

    /** Moves the film to `t` seconds and shows it. */
    const seek = useCallback((t: number) => {
        post({ type: 'seek', t });
        post({ type: 'focus' });
    }, []);

    useEffect(() => {
        if (!openProblem) return;
        const timer = window.setTimeout(() => setOpenProblem(null), 8000);
        return () => window.clearTimeout(timer);
    }, [openProblem]);

    useEffect(() => {
        if (!missedSeek) return;
        const timer = window.setTimeout(() => setMissedSeek(null), 8000);
        return () => window.clearTimeout(timer);
    }, [missedSeek]);

    // Leaving the watch-along takes the reactions off the film, but keeps the
    // link for a reload. A film still on its way is let go.
    useEffect(
        () => () => {
            post({ type: 'unlink' });
            post({ type: 'cancel-open' });
        },
        []
    );

    // A film lost for longer than a reload takes hands the clock back, so play,
    // pause and the timecodes work again (a timecode opens the film anew). The
    // link is kept: the same tab coming back picks it up again.
    useEffect(() => {
        if (!lost) {
            setGone(false);
            return;
        }
        const timer = window.setTimeout(() => setGone(true), GONE_AFTER_MS);
        return () => window.clearTimeout(timer);
    }, [lost]);

    const following = installed && link !== null && !gone;

    return useMemo(
        () => ({
            installed,
            sources,
            refresh,
            link,
            following,
            lost,
            gone,
            last,
            connect,
            unlink,
            focus,
            seek,
            missedSeek,
            opening,
            openProblem,
            open,
            cancelOpen,
        }),
        [
            installed,
            sources,
            refresh,
            link,
            following,
            lost,
            gone,
            last,
            connect,
            unlink,
            focus,
            seek,
            missedSeek,
            opening,
            openProblem,
            open,
            cancelOpen,
        ]
    );
}

export type StreamLink = ReturnType<typeof useStreamLink>;
