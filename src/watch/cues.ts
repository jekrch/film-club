/**
 * Cue editing with undo, and turning tracks into the feed.
 *
 * Every change to a member's cues is an operation that knows its own inverse,
 * so undo and redo are a walk along two stacks. The stacks are stored with the
 * draft, so undo still works after a reload.
 */

import { REACTIONS } from '../components/responses/reactions';
import type { ReactionKey } from '../types/responses';
import type { WatchCue, WatchTrack } from '../types/watchAlong';
import { WATCH_LIMITS } from '../types/watchAlong';

export type CueOp =
    | { type: 'add'; cue: WatchCue }
    | { type: 'remove'; cue: WatchCue }
    | { type: 'update'; before: WatchCue; after: WatchCue }
    | { type: 'batch'; ops: CueOp[] };

export interface CueHistory {
    cues: WatchCue[];
    undo: CueOp[];
    redo: CueOp[];
}

/** How many operations undo remembers. */
export const UNDO_DEPTH = 200;

/** Repeated taps of one reaction within this many seconds of the first fold into one cue. */
export const MERGE_WINDOW = 5;

/**
 * A cue in the current shape, whatever shape it was stored in.
 *
 * Before reactions could hold several emoji, a cue carried one `reaction` key
 * (from the log wall's fixed set) and one `image`. Drafts saved then are still
 * in members' browsers, so they're read through this rather than trusted.
 */
export function normalizeCue(value: unknown): WatchCue | null {
    if (typeof value !== 'object' || value === null) return null;
    const raw = value as Partial<WatchCue> & { reaction?: string | null; image?: string | null };
    if (typeof raw.id !== 'string' || typeof raw.t !== 'number') return null;

    // Already in the current shape: the same object back, so a caller can tell
    // nothing needed upgrading.
    if (
        Array.isArray(raw.parts) &&
        raw.parts.every((part) => typeof part === 'string') &&
        (raw.parts.length > 0 || (typeof raw.text === 'string' && raw.text.trim() !== ''))
    ) {
        return raw as WatchCue;
    }

    const parts = Array.isArray(raw.parts)
        ? raw.parts.filter((part): part is string => typeof part === 'string')
        : [
              raw.reaction ? REACTIONS[raw.reaction as ReactionKey]?.emoji : undefined,
              raw.image ?? undefined,
          ].filter((part): part is string => typeof part === 'string');
    const text = typeof raw.text === 'string' && raw.text.trim() ? raw.text : null;
    if (parts.length === 0 && text === null) return null;

    const cue: WatchCue = {
        id: raw.id,
        t: raw.t,
        parts,
        text,
        createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
        editedAt: typeof raw.editedAt === 'string' ? raw.editedAt : null,
    };
    if (typeof raw.count === 'number' && raw.count > 1) cue.count = raw.count;
    return cue;
}

/** Every readable cue in a list, in the current shape. */
export const normalizeCues = (values: unknown): WatchCue[] =>
    Array.isArray(values)
        ? values.map(normalizeCue).filter((cue): cue is WatchCue => cue !== null)
        : [];

const byTime = (a: WatchCue, b: WatchCue): number =>
    a.t - b.t || a.createdAt.localeCompare(b.createdAt);

export const sortCues = (cues: WatchCue[]): WatchCue[] => [...cues].sort(byTime);

/** A short random id, the shape the worker accepts (`[a-z0-9]{6,16}`). */
export function newCueId(): string {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

/** Rounds a time to the tenth the worker keeps. */
export const roundTime = (t: number): number =>
    Math.round(Math.min(Math.max(t, 0), WATCH_LIMITS.maxTime) * 10) / 10;

function apply(cues: WatchCue[], op: CueOp): WatchCue[] {
    switch (op.type) {
        case 'add':
            return sortCues([...cues.filter((cue) => cue.id !== op.cue.id), op.cue]);
        case 'remove':
            return cues.filter((cue) => cue.id !== op.cue.id);
        case 'update':
            return sortCues(cues.map((cue) => (cue.id === op.after.id ? op.after : cue)));
        case 'batch':
            return op.ops.reduce(apply, cues);
    }
}

function invert(op: CueOp): CueOp {
    switch (op.type) {
        case 'add':
            return { type: 'remove', cue: op.cue };
        case 'remove':
            return { type: 'add', cue: op.cue };
        case 'update':
            return { type: 'update', before: op.after, after: op.before };
        case 'batch':
            return { type: 'batch', ops: [...op.ops].reverse().map(invert) };
    }
}

export const emptyHistory = (cues: WatchCue[] = []): CueHistory => ({
    cues: sortCues(cues),
    undo: [],
    redo: [],
});

/** Applies an operation and makes it the next thing undo takes back. */
export function perform(history: CueHistory, op: CueOp): CueHistory {
    if (op.type === 'batch' && op.ops.length === 0) return history;
    return {
        cues: apply(history.cues, op),
        undo: [...history.undo, op].slice(-UNDO_DEPTH),
        redo: [],
    };
}

export function undo(history: CueHistory): CueHistory {
    const op = history.undo[history.undo.length - 1];
    if (!op) return history;
    return {
        cues: apply(history.cues, invert(op)),
        undo: history.undo.slice(0, -1),
        redo: [...history.redo, op],
    };
}

export function redo(history: CueHistory): CueHistory {
    const op = history.redo[history.redo.length - 1];
    if (!op) return history;
    return {
        cues: apply(history.cues, op),
        undo: [...history.undo, op],
        redo: history.redo.slice(0, -1),
    };
}

/** What a member just sent from the tray. */
export interface CueDraft {
    t: number;
    parts: string[];
    text: string | null;
}

const sameParts = (a: string[], b: string[]): boolean =>
    a.length === b.length && a.every((part, i) => part === b[i]);

/**
 * The operation for a new reaction. A bare reaction tapped again within
 * {@link MERGE_WINDOW} seconds of the same one (a burst) raises that cue's count rather
 * than adding another, so a laughing fit is one 😂×4 instead of four rows.
 */
export function addCueOp(cues: WatchCue[], draft: CueDraft, now: string): CueOp {
    const bare = draft.text === null && draft.parts.length > 0;
    if (bare) {
        const previous = cues.find(
            (cue) =>
                cue.text === null &&
                sameParts(cue.parts, draft.parts) &&
                draft.t >= cue.t &&
                draft.t - cue.t <= MERGE_WINDOW &&
                (cue.count ?? 1) < WATCH_LIMITS.count
        );
        if (previous) {
            return {
                type: 'update',
                before: previous,
                after: { ...previous, count: (previous.count ?? 1) + 1 },
            };
        }
    }
    return {
        type: 'add',
        cue: {
            id: newCueId(),
            t: roundTime(draft.t),
            parts: draft.parts,
            text: draft.text,
            createdAt: now,
            editedAt: null,
        },
    };
}

/** An edit to one cue, stamped as edited. */
export function editCueOp(cue: WatchCue, changes: Partial<WatchCue>, now: string): CueOp {
    const after: WatchCue = { ...cue, ...changes, editedAt: now };
    if (changes.t !== undefined) after.t = roundTime(changes.t);
    return { type: 'update', before: cue, after };
}

/**
 * Moves one cue to a new time, and with `ripple` every cue after it by the same
 * amount. The ripple is how a member repairs a stretch where they forgot to
 * pause: fix the first wrong cue, and everything after follows. One operation,
 * so one undo.
 */
export function retimeOp(cues: WatchCue[], target: WatchCue, t: number, ripple: boolean): CueOp {
    const delta = roundTime(t) - target.t;
    const moved = ripple
        ? cues.filter(
              (cue) =>
                  cue.id === target.id ||
                  cue.t > target.t ||
                  (cue.t === target.t && cue.createdAt > target.createdAt)
          )
        : [target];
    return {
        type: 'batch',
        ops: moved.map((cue) => ({
            type: 'update' as const,
            before: cue,
            after: { ...cue, t: roundTime(cue.t + delta) },
        })),
    };
}

/** One member's place on the viewer's own player, for lining up their track. */
export interface Alignment {
    /** The track's start mark; null counts as 0:00. */
    trackStart: number | null;
    /** The viewer's own start mark; null counts as 0:00. */
    viewerStart: number | null;
    /** The viewer's manual correction for this track, in seconds. */
    offset: number;
}

/**
 * Where a moment on someone's track falls on the viewer's player: the same
 * distance from the film's first image on both copies, plus any correction.
 */
export const alignTime = (t: number, alignment: Alignment): number =>
    t - (alignment.trackStart ?? 0) + (alignment.viewerStart ?? 0) + alignment.offset;

/** One line of the feed: a cue, placed on the viewer's player. */
export interface FeedItem {
    key: string;
    /** Where it falls on the viewer's player. */
    at: number;
    members: string[];
    cue: WatchCue;
    /** True for the viewer's own cues, which can be edited. */
    own: boolean;
}

/** Bare reactions from different members within this many seconds share a line. */
export const GROUP_WINDOW = 4;

/**
 * Every track's cues on the viewer's player, oldest first, with bare reactions
 * that match grouped into one line. Text is never grouped: each remark is
 * someone's own.
 */
export function buildFeed(
    own: { member: string; cues: WatchCue[] } | null,
    others: { track: WatchTrack; alignment: Alignment }[]
): FeedItem[] {
    const items: FeedItem[] = [];
    if (own) {
        for (const cue of own.cues) {
            items.push({ key: `own-${cue.id}`, at: cue.t, members: [own.member], cue, own: true });
        }
    }
    for (const { track, alignment } of others) {
        for (const cue of track.cues) {
            items.push({
                key: `${track.member}-${cue.id}`,
                at: alignTime(cue.t, alignment),
                members: [track.member],
                cue,
                own: false,
            });
        }
    }
    items.sort((a, b) => a.at - b.at || a.cue.createdAt.localeCompare(b.cue.createdAt));

    const grouped: FeedItem[] = [];
    for (const item of items) {
        const last = grouped[grouped.length - 1];
        const groupable =
            last &&
            !last.own &&
            !item.own &&
            last.cue.text === null &&
            item.cue.text === null &&
            sameParts(last.cue.parts, item.cue.parts) &&
            item.at - last.at <= GROUP_WINDOW &&
            !last.members.includes(item.members[0]);
        if (groupable) {
            grouped[grouped.length - 1] = { ...last, members: [...last.members, ...item.members] };
        } else {
            grouped.push(item);
        }
    }
    return grouped;
}

/** How many feed items have happened by `now`: the feed shows exactly these. */
export function arrivedCount(feed: FeedItem[], now: number): number {
    let low = 0;
    let high = feed.length;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (feed[mid].at <= now) low = mid + 1;
        else high = mid;
    }
    return low;
}

/**
 * The density strip: how many cues fall in each of `buckets` slices of the
 * film, split into the viewer's own and everyone else's.
 */
export function densityBuckets(
    feed: FeedItem[],
    duration: number,
    buckets: number
): { own: number; club: number }[] {
    const result = Array.from({ length: buckets }, () => ({ own: 0, club: 0 }));
    if (duration <= 0) return result;
    for (const item of feed) {
        const index = Math.min(
            buckets - 1,
            Math.max(0, Math.floor((item.at / duration) * buckets))
        );
        const weight = item.members.length * (item.cue.count ?? 1);
        if (item.own) result[index].own += weight;
        else result[index].club += weight;
    }
    return result;
}
