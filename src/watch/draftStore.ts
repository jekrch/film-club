/**
 * Watch-along drafts and preferences, kept in `localStorage`.
 *
 * The draft is written on every change, so the clock and every cue survive a
 * reload, a tab the OS killed, or a dead battery. `localStorage` rather than
 * `sessionStorage` (where the sign-in token lives), because iOS's redirect
 * sign-in navigates away and a killed tab loses session storage.
 *
 * Drafts are keyed by member, so two people sharing a device don't collide. A
 * signed-out visitor watching with the club gets a `guest` draft, which holds
 * the clock and their start mark but never cues.
 */

import type { ClockState } from './clock';
import { STOPPED } from './clock';
import type { CueHistory } from './cues';
import { emptyHistory, normalizeCues, sortCues } from './cues';
import type { TrackSource, WatchTrack } from '../types/watchAlong';
import { DEFAULT_SOURCE } from '../types/watchAlong';
import { memberSlug } from '../types/watched';

export interface WatchDraft {
    v: 1;
    imdbID: string;
    /** Whose draft this is, or null for a guest. */
    member: string | null;
    /** For the resume pill, which has no film data to hand. */
    title: string;
    clock: ClockState;
    /** False until the member presses Start (or browses), which leaves the start screen. */
    started: boolean;
    startMark: number | null;
    source: TrackSource;
    note: string | null;
    history: CueHistory;
    /** The published version this draft continues, if any. */
    basePublishedAt: string | null;
    /** The viewer's correction for each other member's track, in seconds. */
    offsets: Record<string, number>;
    /** Members whose tracks the viewer has switched off. */
    hidden: string[];
    updatedAt: string;
    backedUpAt: string | null;
}

const PREFIX = 'cc.watch.draft:';
const ACTIVE_KEY = 'cc.watch.active';
const MEMBER_KEY = 'cc.watch.member';
const PREFS_KEY = 'cc.watch.prefs';

/** Fired on `window` whenever this tab changes a draft or the active session. */
export const DRAFT_EVENT = 'cc-watch-draft';

const ownerSlug = (member: string | null): string => (member ? memberSlug(member) : 'guest');

export const draftKey = (member: string | null, imdbID: string): string =>
    `${PREFIX}${ownerSlug(member)}:${imdbID}`;

function read<T>(key: string): T | null {
    try {
        const text = localStorage.getItem(key);
        return text ? (JSON.parse(text) as T) : null;
    } catch {
        return null;
    }
}

/** False when storage refused the write (private mode, quota). */
function write(key: string, value: unknown): boolean {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

function remove(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        // Nothing to clean up if storage is unavailable.
    }
}

const announce = () => window.dispatchEvent(new Event(DRAFT_EVENT));

/** Whether this browser will keep a draft at all. */
export function storageAvailable(): boolean {
    try {
        const probe = `${PREFIX}probe`;
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return true;
    } catch {
        return false;
    }
}

const isDraft = (value: unknown): value is WatchDraft =>
    typeof value === 'object' &&
    value !== null &&
    (value as WatchDraft).v === 1 &&
    typeof (value as WatchDraft).imdbID === 'string' &&
    typeof (value as WatchDraft).clock === 'object' &&
    Array.isArray((value as WatchDraft).history?.cues);

export function newDraft(member: string | null, imdbID: string, title: string): WatchDraft {
    return {
        v: 1,
        imdbID,
        member,
        title,
        clock: STOPPED,
        started: false,
        startMark: null,
        source: DEFAULT_SOURCE,
        note: null,
        history: emptyHistory(),
        basePublishedAt: null,
        offsets: {},
        hidden: [],
        updatedAt: new Date().toISOString(),
        backedUpAt: null,
    };
}

/** A draft that continues a published track: its cues, mark and source, with fresh history. */
export function draftFromTrack(track: WatchTrack, title: string): WatchDraft {
    return {
        ...newDraft(track.member, track.imdbID, title),
        startMark: track.startMark,
        source: track.source,
        note: track.note,
        history: emptyHistory(track.cues),
        basePublishedAt: track.updatedAt,
    };
}

/** Reads a draft that arrived from somewhere else (a backup), or null if it isn't one. */
export function parseDraft(value: unknown): WatchDraft | null {
    if (!isDraft(value)) return null;
    const cues = normalizeCues(value.history.cues);
    const upgraded =
        cues.length !== value.history.cues.length ||
        cues.some((cue, i) => cue !== value.history.cues[i]);
    // A draft from before the current cue shape: its cues are upgraded, and its
    // undo history, which holds cues in the old shape, starts afresh.
    return upgraded ? { ...value, history: { cues: sortCues(cues), undo: [], redo: [] } } : value;
}

export const loadDraft = (member: string | null, imdbID: string): WatchDraft | null =>
    parseDraft(read(draftKey(member, imdbID)));

export function saveDraft(draft: WatchDraft): boolean {
    const ok = write(draftKey(draft.member, draft.imdbID), draft);
    announce();
    return ok;
}

export function deleteDraft(member: string | null, imdbID: string): void {
    remove(draftKey(member, imdbID));
    const active = activeSession();
    if (active && active.imdbID === imdbID && active.member === member) remove(ACTIVE_KEY);
    announce();
}

/** One member's drafts on this device, newest first. */
export function listDrafts(
    member: string
): { imdbID: string; title: string; updatedAt: string; cues: number }[] {
    const prefix = `${PREFIX}${ownerSlug(member)}:`;
    const found: { imdbID: string; title: string; updatedAt: string; cues: number }[] = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key?.startsWith(prefix)) continue;
            const draft = parseDraft(read(key));
            if (draft && draft.history.cues.length > 0) {
                found.push({
                    imdbID: draft.imdbID,
                    title: draft.title,
                    updatedAt: draft.updatedAt,
                    cues: draft.history.cues.length,
                });
            }
        }
    } catch {
        return [];
    }
    return found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The session the resume pill follows: whichever draft was last started. */
export interface ActiveSession {
    imdbID: string;
    member: string | null;
}

export const activeSession = (): ActiveSession | null => read<ActiveSession>(ACTIVE_KEY);

export function setActiveSession(session: ActiveSession | null): void {
    if (session) write(ACTIVE_KEY, session);
    else remove(ACTIVE_KEY);
    announce();
}

/**
 * The last member who recorded on this device. A sign-in can lapse mid-film,
 * and a killed tab loses the token with it, so the watch page uses this to
 * find their draft and keep recording while signed out.
 */
export const lastMember = (): string | null => read<string>(MEMBER_KEY);

export const rememberMember = (member: string): void => {
    write(MEMBER_KEY, member);
};

export type StampMode = 'open' | 'send';

export interface WatchPrefs {
    /** When a reaction is timed: when the tray opens, or when it's sent. */
    stampAt: StampMode;
    /** No still behind the timecode. */
    pureBlack: boolean;
    /** Show the club's tracks. */
    showClub: boolean;
    /**
     * Stage each arriving club reaction large, with a glow at the screen's
     * edge, and keep the screen on while the club's reactions play: for a
     * phone set down beside the viewer.
     */
    spotlight: boolean;
    /** Ask the browser to keep the screen on. */
    keepAwake: boolean;
    /** Announce arriving reactions to a screen reader. */
    announce: boolean;
    /**
     * Starred emoji and uploads, in the order they were starred. The first eight
     * are the tray's quick row and the 1–8 keys. Synced through the worker when
     * it can be (see `useWatchSession`).
     */
    favourites: string[];
    /** The last reactions used, newest first. */
    recents: string[];
    /** 0 for the default yellow, 1–5 light to dark. */
    skinTone: number;
    /** When favourites or skin tone last changed here, and when the server last agreed. */
    pickerChangedAt: number;
    pickerSyncedAt: number;
    disclaimerDismissed: boolean;
    startHintDismissed: boolean;
    /** The source last picked, offered first next time. */
    source: TrackSource;
}

/** What a new member's favourites start as: the site's own classic reactions. */
export const DEFAULT_FAVOURITES = ['😂', '🔥', '😮', '😢', '👏', '🤯', '😬', '❤️'];

/** How many recent reactions the picker remembers. */
export const RECENTS_KEPT = 32;

export const DEFAULT_PREFS: WatchPrefs = {
    stampAt: 'open',
    pureBlack: false,
    showClub: true,
    spotlight: true,
    keepAwake: false,
    announce: false,
    favourites: DEFAULT_FAVOURITES,
    recents: [],
    skinTone: 0,
    pickerChangedAt: 0,
    pickerSyncedAt: 0,
    disclaimerDismissed: false,
    startHintDismissed: false,
    source: DEFAULT_SOURCE,
};

/** Puts reactions at the front of the recents, once each. */
export const withRecents = (recents: string[], used: string[]): string[] =>
    [...new Set([...[...used].reverse(), ...recents])].slice(0, RECENTS_KEPT);

/** Stars a reaction, or takes the star off. */
export const toggleFavourite = (favourites: string[], part: string): string[] =>
    favourites.includes(part) ? favourites.filter((p) => p !== part) : [...favourites, part];

export const loadPrefs = (): WatchPrefs => ({
    ...DEFAULT_PREFS,
    ...(read<Partial<WatchPrefs>>(PREFS_KEY) ?? {}),
});

export const savePrefs = (prefs: WatchPrefs): void => {
    write(PREFS_KEY, prefs);
};
