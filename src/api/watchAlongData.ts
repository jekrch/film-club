/**
 * Published watch-alongs and the custom reaction library, as the latest deploy
 * published them under `/data/`, with this tab's own writes laid over the top
 * until a deploy catches up.
 *
 * Tracks aren't bundled: `data-deploy.yml` publishes a track commit in about a
 * minute without a build. The library's images do need a build, so a picture
 * someone just uploaded is drawn from the copy their browser sent
 * ({@link rememberPreview}) until it's served.
 *
 * The overlay works like `writeCache.ts`: each write is kept in
 * `sessionStorage` and dropped the moment a fetch agrees with it, so a read is
 * never older than this tab's last save.
 */

import { useEffect, useState } from 'react';

import { DATA_BASE } from '../config/editorEnv';
import { normalizeCues } from '../watch/cues';
import { memberSlug } from '../types/watched';
import type {
    CustomReaction,
    WatchAlongIndex,
    WatchAlongIndexEntry,
    WatchTrack,
} from '../types/watchAlong';

/** Fired on `window` when the overlay changes, so open views re-read. */
export const WATCH_DATA_EVENT = 'cc-watch-data';

const OVERLAY_KEY = 'cc.watch.overlay';

interface Overlay {
    /** IMDb id → member → their track as last saved here, or null once taken down. */
    tracks: Record<string, Record<string, WatchTrack | null>>;
    added: CustomReaction[];
    removed: string[];
}

function readOverlay(): Overlay {
    try {
        const parsed = JSON.parse(sessionStorage.getItem(OVERLAY_KEY) ?? 'null') as Overlay | null;
        if (parsed && typeof parsed === 'object') {
            return {
                tracks: parsed.tracks ?? {},
                added: parsed.added ?? [],
                removed: parsed.removed ?? [],
            };
        }
    } catch {
        // Fall through to an empty overlay.
    }
    return { tracks: {}, added: [], removed: [] };
}

function writeOverlay(overlay: Overlay): void {
    try {
        sessionStorage.setItem(OVERLAY_KEY, JSON.stringify(overlay));
    } catch {
        // The overlay is a nicety; the deploy is the source of truth.
    }
    window.dispatchEvent(new Event(WATCH_DATA_EVENT));
}

async function fetchData<T>(path: string): Promise<T | null> {
    const response = await fetch(`${DATA_BASE}/${path}`, { cache: 'no-cache' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Couldn't load ${path} (${response.status}).`);
    return (await response.json()) as T;
}

const summarize = (track: WatchTrack): WatchAlongIndexEntry => ({
    member: track.member,
    cues: track.cues.length,
    startMark: track.startMark,
    source: track.source,
    updatedAt: track.updatedAt,
});

let indexRequest: Promise<WatchAlongIndex> | null = null;

/** Who has a track for which film. Fetched once per page load; empty if it can't be read. */
async function fetchIndex(): Promise<WatchAlongIndex> {
    indexRequest ??= fetchData<WatchAlongIndex>('watchalongs/index.json')
        .then((index) => index ?? {})
        .catch(() => {
            indexRequest = null;
            return {};
        });
    const fetched = await indexRequest;

    // Lay this tab's saves over the deployed index, and forget each one the
    // index already reflects.
    const overlay = readOverlay();
    const index: WatchAlongIndex = { ...fetched };
    let settled = false;
    for (const [imdbID, members] of Object.entries(overlay.tracks)) {
        for (const [member, track] of Object.entries(members)) {
            const entries = index[imdbID] ?? [];
            const deployed = entries.find((entry) => entry.member === member);
            const agrees = track === null ? !deployed : deployed?.updatedAt === track.updatedAt;
            if (agrees) {
                delete overlay.tracks[imdbID][member];
                settled = true;
                continue;
            }
            const rest = entries.filter((entry) => entry.member !== member);
            index[imdbID] = (track ? [...rest, summarize(track)] : rest).sort((a, b) =>
                a.member.localeCompare(b.member)
            );
        }
    }
    if (settled) writeOverlay(overlay);
    return index;
}

/** One member's published track for a film, or null when they have none. */
export async function fetchTrack(imdbID: string, member: string): Promise<WatchTrack | null> {
    const local = readOverlay().tracks[imdbID]?.[member];
    if (local !== undefined) return local && { ...local, cues: normalizeCues(local.cues) };
    try {
        const track = await fetchData<WatchTrack>(
            `watchalongs/${imdbID}/${memberSlug(member)}.json`
        );
        return track && { ...track, cues: normalizeCues(track.cues) };
    } catch {
        return null;
    }
}

export function rememberPublished(track: WatchTrack): void {
    const overlay = readOverlay();
    (overlay.tracks[track.imdbID] ??= {})[track.member] = track;
    writeOverlay(overlay);
}

export function rememberUnpublished(imdbID: string, member: string): void {
    const overlay = readOverlay();
    (overlay.tracks[imdbID] ??= {})[member] = null;
    writeOverlay(overlay);
}

let libraryRequest: Promise<CustomReaction[]> | null = null;

/** The club's uploaded reactions, oldest first. */
async function fetchLibrary(): Promise<CustomReaction[]> {
    libraryRequest ??= fetchData<{ reactions?: CustomReaction[] }>('reactions/custom.json')
        .then((file) => file?.reactions ?? [])
        .catch(() => {
            libraryRequest = null;
            return [];
        });
    const fetched = await libraryRequest;

    const overlay = readOverlay();
    const ids = new Set(fetched.map((entry) => entry.id));
    const stillAdded = overlay.added.filter((entry) => !ids.has(entry.id));
    const stillRemoved = overlay.removed.filter((id) => ids.has(id));
    if (
        stillAdded.length !== overlay.added.length ||
        stillRemoved.length !== overlay.removed.length
    ) {
        writeOverlay({ ...overlay, added: stillAdded, removed: stillRemoved });
    }
    return [...fetched, ...stillAdded].filter((entry) => !stillRemoved.includes(entry.id));
}

export function rememberCustomReaction(reaction: CustomReaction): void {
    const overlay = readOverlay();
    overlay.added = [...overlay.added.filter((entry) => entry.id !== reaction.id), reaction];
    overlay.removed = overlay.removed.filter((id) => id !== reaction.id);
    writeOverlay(overlay);
}

export function forgetCustomReaction(id: string): void {
    const overlay = readOverlay();
    overlay.added = overlay.added.filter((entry) => entry.id !== id);
    overlay.removed = [...overlay.removed.filter((entry) => entry !== id), id];
    writeOverlay(overlay);
}

const previews = new Map<string, string>();

/**
 * The bytes a member just uploaded, as a `data:` URL, for drawing their new
 * reaction before the deploy serves it. Kept in memory, and in session storage
 * when small enough, so a reload in the meantime still draws it.
 */
export function rememberPreview(image: string, dataUrl: string): void {
    previews.set(image, dataUrl);
    if (dataUrl.length < 300 * 1024) {
        try {
            sessionStorage.setItem(`cc.watch.preview:${image}`, dataUrl);
        } catch {
            // Memory alone, then.
        }
    }
}

export function previewFor(image: string): string | undefined {
    const cached = previews.get(image);
    if (cached) return cached;
    try {
        return sessionStorage.getItem(`cc.watch.preview:${image}`) ?? undefined;
    } catch {
        return undefined;
    }
}

/** Re-reads whenever this tab's overlay changes. */
function useOverlayVersion(): number {
    const [version, setVersion] = useState(0);
    useEffect(() => {
        const bump = () => setVersion((v) => v + 1);
        window.addEventListener(WATCH_DATA_EVENT, bump);
        return () => window.removeEventListener(WATCH_DATA_EVENT, bump);
    }, []);
    return version;
}

/** The watch-along index, or null while it loads. */
export function useWatchAlongIndex(): WatchAlongIndex | null {
    const version = useOverlayVersion();
    const [index, setIndex] = useState<WatchAlongIndex | null>(null);
    useEffect(() => {
        let live = true;
        void fetchIndex().then((value) => {
            if (live) setIndex(value);
        });
        return () => {
            live = false;
        };
    }, [version]);
    return index;
}

/** The club's uploaded reactions. Empty until loaded. */
export function useCustomReactions(): CustomReaction[] {
    const version = useOverlayVersion();
    const [library, setLibrary] = useState<CustomReaction[]>([]);
    useEffect(() => {
        let live = true;
        void fetchLibrary().then((value) => {
            if (live) setLibrary(value);
        });
        return () => {
            live = false;
        };
    }, [version]);
    return library;
}

/** Forgets what's been fetched, so the next read goes to the network. For Refresh, and tests. */
export function resetWatchAlongData(): void {
    indexRequest = null;
    libraryRequest = null;
    window.dispatchEvent(new Event(WATCH_DATA_EVENT));
}

/** The members with a published track for a film. Empty while the index loads. */
export function useWatchAlongMembers(imdbID: string | null | undefined): string[] {
    const index = useWatchAlongIndex();
    return imdbID ? (index?.[imdbID] ?? []).map((entry) => entry.member) : [];
}
