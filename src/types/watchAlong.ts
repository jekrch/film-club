/**
 * Watch-alongs: a member's reactions to a film, timed to the film as they
 * watched it, which anyone can then play back in time with their own copy.
 *
 * A **track** is one member's reactions to one film (one per member per film,
 * like the watch log). A **cue** is one reaction on it. Times are the
 * recorder's **player time**, the number on their own TV, with the start mark
 * (where the film's first image fell on their copy) beside them. That is what
 * lets copies with different intros line up. See `docs/watch-along-plan.md`.
 *
 * Mirrors `WatchCue`, `WatchTrack` and `CustomReaction` in
 * `worker/src/types.ts`, which validates them.
 */

export interface WatchCue {
    /** Made in the browser, so undo and edits can find a cue before it's ever saved. */
    id: string;
    /** Seconds of the recorder's player time, to a tenth. */
    t: number;
    /**
     * What they reacted with, in order: each an emoji, or an uploaded reaction's
     * site path (`/images/reactions/…`). See {@link isImagePart}.
     */
    parts: string[];
    text: string | null;
    /** 2 or more when the same reaction was sent several times in a burst. */
    count?: number;
    createdAt: string;
    editedAt: string | null;
}

/** True for a part that's an uploaded picture rather than an emoji. */
export const isImagePart = (part: string): boolean => part.startsWith('/images/reactions/');

export type SourceKind = 'criterion-channel' | 'streaming' | 'disc' | 'cinema' | 'other';

export interface TrackSource {
    kind: SourceKind;
    /** "Max", "Kanopy", "Arrow Blu-ray". */
    label: string | null;
    /** "Director's cut", "2K restoration". */
    edition: string | null;
}

export const SOURCE_LABELS: Record<SourceKind, string> = {
    'criterion-channel': 'Criterion Channel',
    streaming: 'Streaming',
    disc: 'Disc',
    cinema: 'Cinema',
    other: 'Somewhere else',
};

export const DEFAULT_SOURCE: TrackSource = {
    kind: 'criterion-channel',
    label: null,
    edition: null,
};

/** A published track, as `data/watchalongs/<imdbID>/<member>.json` holds it. */
export interface WatchTrack {
    imdbID: string;
    member: string;
    /** Player time of the film's first image, or null when the member didn't mark it. */
    startMark: number | null;
    source: TrackSource;
    note: string | null;
    cues: WatchCue[];
    publishedAt: string;
    updatedAt: string;
}

/** One line of `data/watchalongs/index.json`: a track without its cues. */
export interface WatchAlongIndexEntry {
    member: string;
    cues: number;
    startMark: number | null;
    source: TrackSource | null;
    updatedAt: string;
}

/** `data/watchalongs/index.json`: IMDb id → its tracks, by member name. */
export type WatchAlongIndex = Record<string, WatchAlongIndexEntry[]>;

/** One picture in the club's uploaded reaction library. */
export interface CustomReaction {
    id: string;
    owner: string;
    label: string;
    /** `/images/reactions/<id>.<ext>`. */
    image: string;
    createdAt: string;
}

/** Mirrors `WATCH_LIMITS` in `worker/src/watchValidate.ts` where the site needs one. */
export const WATCH_LIMITS = {
    cues: 3000,
    text: 500,
    note: 300,
    sourceLabel: 60,
    edition: 80,
    maxTime: 6 * 60 * 60,
    count: 99,
    parts: 12,
    favourites: 96,
    customLabel: 40,
    reactionBytes: 1024 * 1024,
} as const;
