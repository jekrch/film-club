/**
 * Shared types for the editing worker.
 *
 * The list and override shapes here mirror `src/types/list.ts` and the
 * `overrides.json` schema that `.github/scripts/apply_overrides.py` reads. They
 * are duplicated rather than imported because the worker deploys on its own and
 * has no build-time link to the site bundle; if either side changes, both must.
 */

import type { REACTION_KEYS } from './validate';

/** Bindings declared in `wrangler.toml` plus the secrets set with `wrangler secret put`. */
export interface Env {
    /** OAuth web client ID; the `aud` every ID token must carry. */
    GOOGLE_CLIENT_ID: string;
    /** `owner/repo` the worker commits to. */
    GITHUB_REPO: string;
    /** Comma-separated list of origins allowed to call the worker. */
    ALLOWED_ORIGIN: string;
    /** Fine-grained PAT, Contents: read and write, this repo only. */
    GITHUB_TOKEN: string;
    /** JSON object mapping a verified Google email to a `club.json` member name. */
    MEMBER_EMAILS: string;
    /** JSON array (or comma-separated list) of emails allowed to edit anyone's data. */
    ADMIN_EMAILS: string;
    /** Used only by the film-search proxy, so the key never ships in the bundle. */
    OMDB_API_KEY: string;
    /**
     * Watch-along draft backups. Optional: until the namespace is created and
     * bound in `wrangler.toml`, the draft routes answer 503 and the site keeps
     * drafts on the device alone. Publishing doesn't need it.
     */
    WATCH_DRAFTS?: DraftNamespace;
}

/**
 * The slice of a KV namespace the draft routes use. Declared here rather than
 * taken from `@cloudflare/workers-types`, because the site's own typecheck reads
 * this file and has no Workers types.
 */
export interface DraftNamespace {
    get(key: string): Promise<string | null>;
    get(key: string, type: 'json'): Promise<unknown>;
    put(
        key: string,
        value: string,
        options?: { expirationTtl?: number; metadata?: unknown }
    ): Promise<void>;
    delete(key: string): Promise<void>;
    list<Metadata = unknown>(options: {
        prefix: string;
    }): Promise<{ keys: { name: string; metadata?: Metadata }[] }>;
}

/** A caller resolved from a verified ID token. */
export interface Member {
    /** The `club.json` display name, e.g. `Andy`. */
    name: string;
    /** Lowercased verified Google email. */
    email: string;
    admin: boolean;
}

/** One film on a list. `rank` is 1-based and positional — the worker renumbers on save. */
export interface FilmListEntry {
    rank: number;
    imdbID: string;
    description: string | null;
    /** An `https` image the member picked as the row's background art, or null. */
    image: string | null;
    /** An `https` image the member picked as the film's poster, or null. */
    posterImage: string | null;
    /** A YouTube video key (or `vimeo:ID`) the member picked as the trailer, or null. */
    trailerKey: string | null;
    /** True when the row should offer no trailer at all; wins over `trailerKey`. */
    hideTrailer: boolean;
    /**
     * The owner's score for this pick out of 9, or null when they gave none
     * here — the site then falls back to their watch log and club rating, which
     * is a read-side concern the worker takes no part in.
     */
    score: number | null;
}

/** A single member-curated list, exactly as it is stored in `lists.json`. */
export interface FilmListDefinition {
    id: string;
    name: string;
    owner: string;
    description: string | null;
    /** Whether the list's order renders as a numbered ranking. */
    ranked: boolean;
    /**
     * When the list was created, as an ISO instant. Stamped once, on create, and
     * carried through every later save — a rename or a reorder must not redate
     * the list, because the site places it on a chronological wall by this field.
     *
     * Optional only for the lists written before it existed; the worker sets it
     * on everything it creates from here on. Mirrors `createdAt` in
     * `src/types/list.ts`.
     */
    createdAt?: string;
    entries: FilmListEntry[];
}

/**
 * One film a member watched on their own, as stored in their file under
 * `src/assets/watched/`.
 *
 * Unlike {@link RatingOverride} every field is always present, `null` when
 * unset. There is no presence semantics to honor here because there is no
 * second writer: the sheet knows nothing about personal watches, so a blank is
 * simply a blank rather than "defer to whatever the sheet said".
 */
export interface WatchedEntry {
    imdbID: string;
    /** `YYYY-MM-DD`. Sorts lexicographically, which is why it isn't the sheet's `MM/DD/YYYY`. */
    watchDate: string;
    score: number | null;
    scoreQualifier: string | null;
    blurb: string | null;
    /** An `https` image the member picked as the row's background art, or null. */
    image: string | null;
    /** An `https` image the member picked as the film's poster, or null. */
    posterImage: string | null;
    /** A YouTube video key (or `vimeo:ID`) the member picked as the trailer, or null. */
    trailerKey: string | null;
    /** True when the row should offer no trailer at all; wins over `trailerKey`. */
    hideTrailer: boolean;
    /**
     * An `https` link to where the member watches this film, or null to use the
     * one CI found. Absent on entries written before the field existed.
     */
    streamUrl?: string | null;
    updatedAt: string;
}

/**
 * Every member's log at once: display name → their entries, newest watch first.
 *
 * Not a file any more. Each member's log is its own file
 * (`src/assets/watched/<slug>.json`, a bare {@link WatchedEntry} array; see
 * `watchedPath` in `github.ts`), and this is what the legacy
 * `GET /api/watched` assembles from them.
 *
 * **Nothing in here ever reaches `films.json`.** `apply_overrides.py` reads
 * `overrides.json` only, so a personal watch cannot enter club data, the
 * almanac, or any statistic — a member may log a film the club also watched,
 * and the two scores stay independent by construction.
 */
export type WatchedLog = Record<string, WatchedEntry[]>;

/**
 * One award the club handed a member for one film, as stored in `trophies.json`.
 *
 * Unlike a rating or a watch-log entry this is not a record of the caller's own
 * contribution: a trophy is something members give *each other*, so `recipient`
 * and `awardedBy` are different people in the ordinary case. That is why the
 * ownership check on this write is not the usual "you may only edit your own" —
 * see `resolveTrophyEditor` in `validate.ts` for the rule that replaces it.
 *
 * `id` is assigned by the worker on create and immutable afterwards, so an award
 * can be renamed without the client losing its handle on the row.
 */
export interface Trophy {
    id: string;
    /** A `club.json` display name, e.g. `Andy`. */
    recipient: string;
    /** What the award is called, e.g. `Togetherness Trophy`. */
    award: string;
    /** Why they got it, e.g. `for having a lot of work to do`. Null when unsaid. */
    note: string | null;
    /** Provenance: the member who handed it out. Fixed at create. */
    awardedBy: string;
    awardedAt: string;
}

/**
 * The shape of `src/assets/trophies.json`: IMDb id → the awards on that film.
 *
 * Keyed by film rather than by member — the mirror image of {@link WatchedLog} —
 * because a trophy belongs to a screening. Every surface that shows one starts
 * from a film, and a member's shelf is a filter across the whole set rather than
 * a key lookup.
 */
export interface TrophiesFile {
    films: Record<string, Trophy[]>;
}

/**
 * The marks a member can leave on someone's log entry. A fixed set rather than
 * free emoji, so validation is an allowlist and the site has art for each one.
 * The list itself is `REACTION_KEYS` in `validate.ts`.
 */
export type ReactionKey = (typeof REACTION_KEYS)[number];

/**
 * One member's comment on a log entry, as stored in `responses.json`.
 *
 * `author` comes from the token and never from the body, which is the same
 * rule `awardedBy` follows on a trophy and for the same reason: it is the field
 * that decides who may change the row later.
 */
export interface ResponseComment {
    /** Assigned by the worker on create and immutable after. */
    id: string;
    author: string;
    /** Markdown, typed into a plain textarea. */
    body: string;
    createdAt: string;
    /** Null until the author edits it. */
    editedAt: string | null;
}

/**
 * Everything the club has said about one log entry: who left which reaction,
 * and the comments under it, oldest first.
 */
export interface ResponseThread {
    /** Reaction key → the members who left it, in the order they did. */
    reactions: Partial<Record<ReactionKey, string[]>>;
    comments: ResponseComment[];
}

/**
 * The shape of `src/assets/responses.json`: thread id → thread.
 *
 * A thread id is the wall's own event id, `log-<member>-<imdbID>`, which is
 * stable because a rewatch moves an entry's date rather than adding a row.
 * Other kinds of wall event can get threads later without changing this shape.
 */
export interface ResponsesFile {
    threads: Record<string, ResponseThread>;
}

/**
 * One member's edits to their rating of one film.
 *
 * Presence is meaningful: a key that is absent means "the sheet's value stands",
 * an explicit `null` means "deliberately blank".
 */
export interface RatingOverride {
    score?: number | null;
    scoreQualifier?: string | null;
    blurb?: string | null;
    /**
     * When the member's score and review first appeared, stamped only if the
     * sheet had nothing there either, and never moved after that. This is how
     * the wall tells a member catching up on an old club film from one fixing a
     * typo. `apply_overrides.py` copies both into `films.json`.
     */
    scoreAddedAt?: string;
    blurbAddedAt?: string;
    /** Provenance only — `apply_overrides.py` never copies these. */
    updatedBy: string;
    updatedAt: string;
}

/**
 * The club-level and presentation fields members edit on a film.
 *
 * Presence is meaningful here for the same reason it is on {@link RatingOverride}:
 * `films.json` has two writers behind it — the sheet and this worker — so an
 * absent key means "whatever the sheet says stands" and an explicit `null` means
 * "deliberately blank". A member fixing a film's cover must not blank the
 * selector the sheet supplied.
 *
 * `poster` and `backdropImage` are presentation rather than club record: the
 * first replaces OMDb's cover art, which is often the wrong edition or a
 * washed-out scan, and the second is the wide still behind the selection
 * committee and the film's own page.
 */
export interface FilmOverride {
    /** A `club.json` display name — whose pick it was. Null when unrecorded. */
    selector?: string | null;
    /** `MM/DD/YYYY`, the form `films.json` already stores. Null when unwatched. */
    watchDate?: string | null;
    /** An `https` cover to use in place of OMDb's, or null for OMDb's. */
    poster?: string | null;
    /** An `https` wide still for the hero background, or null for TMDb's. */
    backdropImage?: string | null;
    /**
     * Which holiday a seasonal screening is for (`"halloween"`). Set by hand in
     * `overrides.json`, never by this worker: no patch accepts it, and an edit
     * keeps it because `mergeFilm` (index.ts) spreads the stored record.
     */
    holidayPod?: string;
    /** A theatrical outing rather than a selection. Hand-set like `holidayPod`. */
    popcornPod?: boolean;
    /**
     * A curated set of scene stills, replacing the ones the sync takes from
     * TMDb. Hand-set like `holidayPod`, and kept across edits the same way.
     */
    backdropImages?: string[];
    /** Provenance only — `apply_overrides.py` whitelists the fields above. */
    updatedBy: string;
    updatedAt: string;
}

/**
 * The marker that says a film was added to the club on the site.
 *
 * `create_submitted_films.py` looks for it: an id with this marker that's absent
 * from `films.json` still needs its record fetched from OMDb and TMDb. The
 * worker can't write `films.json`, so it commits this and CI builds the record
 * on the next deploy.
 *
 * `title` and `year` come from OMDb when the submission is accepted. They're only
 * used to name the film while it's pending, in the editor and the CI log.
 */
export interface FilmSubmission {
    /** The member who added it. */
    addedBy: string;
    addedAt: string;
    /** OMDb's title at submission time. */
    title: string;
    /** OMDb's release year, or null when it had none. */
    year: string | null;
}

/**
 * Everything recorded against one film in `overrides.json`.
 *
 * `ratings` is always present, `{}` included, so a film added for its art alone
 * still has the shape every reader expects.
 */
export interface FilmOverrideRecord {
    ratings: Record<string, RatingOverride>;
    film?: FilmOverride;
    added?: FilmSubmission;
}

/** The shape of `src/assets/overrides.json`. */
export interface OverridesFile {
    films: Record<string, FilmOverrideRecord>;
}

/** One question and answer on a member's profile interview. */
export interface InterviewItem {
    question: string;
    /** Markdown, like a bio. */
    answer: string;
}

/**
 * Where a member's profile banner gets its art. Mirrors `BackdropMode` in
 * `src/types/team.ts`; `top-rated` is the default and is stored as an absent
 * field rather than the string.
 */
export type BackdropMode = 'top-rated' | 'selected';

/**
 * One club member, exactly as `club.json` stores them. Mirrors `TeamMember` in
 * `src/types/team.ts`.
 *
 * `name` is the join key for the entire site — every rating, list, and watch log
 * is keyed by it — so the worker treats it as immutable and edits nothing else
 * structural. `queue` (the selection rotation) and `color` (a Tailwind token the
 * charts read) are club-wide settings rather than personal ones, and are equally
 * off-limits to a profile write; see `PROFILE_FIELDS` in `validate.ts`.
 */
export interface TeamMember {
    name: string;
    title: string;
    bio: string;
    image: string;
    url?: string;
    queue?: number;
    color?: string;
    interview?: InterviewItem[];
    /** Absent means `top-rated`, which is what every profile was before this existed. */
    backdropMode?: BackdropMode;
    /** IMDb ids, in the order the member chose them. Only read in `selected` mode. */
    backdropFilms?: string[];
    /** Their fantasy team's name on the retrospective, when they've named it themselves. */
    teamName?: string;
}

/** A single OMDB search hit, trimmed to what the add-film picker needs. */
export interface FilmSearchResult {
    imdbID: string;
    title: string;
    year: string | null;
    poster: string | null;
}

/** Where a member watched a film, as a watch-along track records it. */
export interface TrackSource {
    kind: 'criterion-channel' | 'streaming' | 'disc' | 'cinema' | 'other';
    /** "Max", "Kanopy", "Arrow Blu-ray". */
    label: string | null;
    /** "Director's cut", "2K restoration". */
    edition: string | null;
}

/**
 * One reaction on a watch-along track, at a moment in the recorder's player
 * time. Mirrors `WatchCue` in `src/types/watchAlong.ts`.
 */
export interface WatchCue {
    /** Made by the client, so undo and edits can find a cue before it's ever saved. */
    id: string;
    /** Seconds of the recorder's player time, to a tenth. */
    t: number;
    /**
     * What the member reacted with, in order: each one an emoji (😂, 👍🏽, 🇫🇷)
     * or an uploaded reaction's site path (`/images/reactions/…`). Several, when
     * they put a few together before sending.
     */
    parts: string[];
    text: string | null;
    /** Present, 2 or more, when the same reaction was sent several times in a burst. */
    count?: number;
    createdAt: string;
    editedAt: string | null;
}

/** A member's picker settings, kept with their drafts so they follow them between devices. */
export interface WatchPrefs {
    /** Starred emoji and uploads, in the order they starred them. */
    favourites: string[];
    /** 0 for the default yellow, 1–5 light to dark. */
    skinTone: number;
}

/** What a publish carries; the worker adds the rest of {@link WatchTrack}. */
export interface WatchTrackInput {
    /** Player time of the film's first image, or null when the member didn't mark it. */
    startMark: number | null;
    source: TrackSource;
    note: string | null;
    cues: WatchCue[];
}

/**
 * One member's watch-along of one film, as stored in
 * `src/assets/watchalongs/<member>/<imdbID>.json`.
 */
export interface WatchTrack extends WatchTrackInput {
    imdbID: string;
    member: string;
    publishedAt: string;
    updatedAt: string;
}

/** An uploaded reaction as it arrives, after validation. */
export interface CustomReactionUpload {
    contentType: string;
    extension: string;
    base64: string;
    bytes: number;
    label: string;
}

/** One reaction in the club's uploaded library. */
export interface CustomReaction {
    /** The image's file name without its extension, e.g. `jacob-1f4c2a9b3d`. */
    id: string;
    owner: string;
    label: string;
    /** `/images/reactions/<id>.<ext>`. */
    image: string;
    createdAt: string;
}

/** The shape of `src/assets/customReactions.json`. */
export interface CustomReactionsFile {
    reactions: CustomReaction[];
}
