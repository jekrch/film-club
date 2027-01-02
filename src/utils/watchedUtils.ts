import { Film, filmData } from '../types/film';
import type { ListFilmSummary } from '../types/list';
import type { WatchedEntry, WatchedLog } from '../types/watched';
import { findFilmSummary } from '../api/filmSummaries';
import { resolveEntryDetails, type EntryDetails } from './entryDetails';
import { resolveTrailerKey } from './youtube';
import { formatRuntimeMinutes, getFilmWatchUrl } from './filmUtils';
import {
    matchesStream,
    resolveStreamOptions,
    streamFacts,
    type StreamFacts,
    type StreamOption,
} from './streamUrl';
import { MAX_SCORE } from './ratingEditUtils';

/**
 * A watch-log entry with its display metadata filled in.
 *
 * `clubFilm` is the same sanctioned crossover `ResolvedListEntry` has, and it
 * carries the same meaning: present only when the id genuinely resolves in
 * `films.json`, which is what lets the row link to `/films/:imdbId`. It does
 * *not* make the entry a club record — the score and review on this object are
 * the member's own and never feed a club average. A film the club never watched
 * leaves it undefined and links out to IMDb.
 */
export interface ResolvedWatchedEntry extends WatchedEntry {
    /** Null when neither films.json nor the summary cache knows this id. */
    title: string | null;
    year: string | null;
    /** The film's length as `112 min`, or null when nothing knows it. */
    runtime: string | null;
    /**
     * The poster to draw: the member's own {@link WatchedEntry.posterImage} if
     * they set one, otherwise the film's. Resolved here so every surface
     * showing this entry draws the same poster. Null when there is neither.
     */
    poster: string | null;
    /**
     * The YouTube key this row's trailer button plays: the member's own
     * {@link WatchedEntry.trailerKey} if they set one, otherwise the film's, and
     * null when they hid it or nothing knows one.
     *
     * Named apart from the stored field it falls back from because this type
     * *extends* {@link WatchedEntry}: an editor seeded from a resolved entry has
     * to see the member's own override, not the film's trailer wearing its name.
     */
    resolvedTrailerKey: string | null;
    /**
     * What this row's Stream pill lists: the member's own
     * {@link WatchedEntry.streamUrl} first if they set one, then every service
     * CI found for the film (or a club film's own link). Empty when nothing
     * streams it. See {@link resolveStreamOptions}.
     */
    streamOptions: StreamOption[];
    /** Every service the film is on and whether any is free, for the filters. */
    streamFacts: StreamFacts;
    /**
     * What the row's expandable panel shows about the film — tagline, summary,
     * cast — or null when nothing knows any of it.
     */
    details: EntryDetails | null;
    /**
     * Scene art for the wash behind the row, from the summary cache. A club
     * film's own backdrops are reached through {@link clubFilm} instead.
     */
    backdropImages: string[];
    clubFilm?: Film;
}

/**
 * Optional data overrides. Tests pass fixtures rather than reaching for module
 * mocks, and production callers pass the bundled films and summaries by
 * default.
 *
 * `watched` has no bundled default: logs are fetched (`useWatchedLog`), so a
 * caller passes what it fetched, and one that passes nothing sees empty logs.
 */
export interface WatchedDataSources {
    watched?: WatchedLog;
    films?: Film[];
    summaries?: Record<string, ListFilmSummary>;
}

/** Lazy index of the bundled club films, so entry resolution isn't a linear scan. */
let bundledFilmIndex: Map<string, Film> | null = null;

const indexFilms = (films: Film[]): Map<string, Film> => {
    if (films === filmData) {
        bundledFilmIndex ??= new Map(filmData.map((film) => [film.imdbID, film]));
        return bundledFilmIndex;
    }
    return new Map(films.map((film) => [film.imdbID, film]));
};

/**
 * Newest watch first, ties broken on `imdbID`.
 *
 * Duplicated from the worker's `sortWatched` rather than shared, for the same
 * reason the types are: the worker deploys on its own and has no build-time
 * link to this bundle. The site sorts anyway instead of trusting file order —
 * an entry saved a minute ago arrives from the API, not from the bundle, and
 * has to land in the right place on a page that is already rendered.
 */
export const compareWatched = (a: WatchedEntry, b: WatchedEntry): number =>
    a.watchDate === b.watchDate
        ? a.imdbID.localeCompare(b.imdbID)
        : b.watchDate.localeCompare(a.watchDate);

/** A member's log page. */
export const watchedPathFor = (owner: string | undefined | null): string =>
    `/watched/${encodeURIComponent(owner ?? '')}`;

/**
 * The DOM id of one row of the log, which doubles as the anchor another page
 * links to when it wants that row in view on arrival — a profile's watch
 * preview links to `/watched/Andy#log-tt0110912`, and the log page scrolls
 * there rather than dropping the reader at the top of a hundred rows.
 *
 * Both sides go through here so the link and the target can't drift apart.
 */
export const watchedRowId = (imdbID: string): string => `log-${imdbID}`;

/**
 * One member's log, most recent viewing first. Owner matching is
 * case-insensitive because a log is keyed by display name while
 * callers may hold either that or a normalized rating key.
 */
export const getWatchedForMember = (
    name: string | undefined | null,
    sources: WatchedDataSources = {}
): WatchedEntry[] => [...rawLogFor(name, sources)].sort(compareWatched);

/** One member's log as stored, unsorted. Empty for an unknown or missing name. */
const rawLogFor = (
    name: string | undefined | null,
    sources: WatchedDataSources
): readonly WatchedEntry[] => {
    if (!name) return [];
    const normalized = name.trim().toLowerCase();
    if (!normalized) return [];

    const log = sources.watched ?? {};
    const key = Object.keys(log).find((owner) => owner.trim().toLowerCase() === normalized);
    return key === undefined ? [] : log[key];
};

/**
 * One member's entry for one film, if they have logged it. There is at most one
 * — a rewatch moves the date rather than adding a row — so this is a lookup, not
 * a filter.
 */
export const getWatchedEntryFor = (
    name: string | undefined | null,
    imdbID: string,
    sources: WatchedDataSources = {}
): WatchedEntry | undefined => rawLogFor(name, sources).find((entry) => entry.imdbID === imdbID);

/**
 * Fills in an entry's display metadata, preferring the full club record so a
 * film the club also watched can link to its detail page, then the summary
 * cache, then what the search hit that logged it knew, and finally degrading to
 * a title-less placeholder. It never throws on an unknown id: an entry logged
 * from another device has not been through the CI step that fetches its poster,
 * and that should cost the row its artwork, not the whole page.
 */
export const resolveWatchedEntry = (
    entry: WatchedEntry,
    sources: WatchedDataSources = {}
): ResolvedWatchedEntry => {
    const resolved = resolveDisplay(entry, sources);
    const hosts = resolved.clubFilm
        ? undefined
        : findFilmSummary(entry.imdbID, sources.summaries)?.streamServices;
    return { ...resolved, streamFacts: streamFacts(resolved.streamOptions, hosts) };
};

const resolveDisplay = (
    entry: WatchedEntry,
    sources: WatchedDataSources
): Omit<ResolvedWatchedEntry, 'streamFacts'> => {
    const clubFilm = indexFilms(sources.films ?? filmData).get(entry.imdbID);
    // The member's own poster displaces the film's, a club film's included: this
    // row is their private record of a viewing, and swapping its artwork claims
    // nothing about the club's copy — which lives in `films.json` and is never
    // written from here.
    const posterOverride = entry.posterImage ?? null;

    if (clubFilm) {
        return {
            ...entry,
            title: clubFilm.title,
            year: clubFilm.year ?? null,
            runtime: formatRuntimeMinutes(clubFilm.runtime),
            poster: posterOverride ?? clubFilm.poster ?? null,
            resolvedTrailerKey: resolveTrailerKey(entry, clubFilm),
            streamOptions: resolveStreamOptions(entry.streamUrl, null, getFilmWatchUrl(clubFilm)),
            details: resolveEntryDetails(clubFilm, undefined),
            backdropImages: [],
            clubFilm,
        };
    }

    // The bundled cache first, then the live index for a film logged since the
    // last build, then whatever the search hit that logged it knew — which is
    // all there is until CI enriches it, and is why a row logged a minute ago
    // has a title at all.
    const summary = findFilmSummary(entry.imdbID, sources.summaries);
    if (summary) {
        return {
            ...entry,
            title: summary.title,
            year: summary.year ?? null,
            runtime: formatRuntimeMinutes(summary.runtime),
            poster: posterOverride ?? summary.poster ?? null,
            resolvedTrailerKey: resolveTrailerKey(entry, summary),
            streamOptions: resolveStreamOptions(entry.streamUrl, summary.streamOffers),
            details: resolveEntryDetails(undefined, summary),
            backdropImages: summary.backdropImages ?? [],
        };
    }

    return {
        ...entry,
        title: null,
        year: null,
        runtime: null,
        poster: posterOverride,
        resolvedTrailerKey: resolveTrailerKey(entry, null),
        streamOptions: resolveStreamOptions(entry.streamUrl, null),
        details: null,
        backdropImages: [],
    };
};

/** Resolves a whole log, in watch order. */
export const resolveWatchedEntries = (
    entries: WatchedEntry[],
    sources: WatchedDataSources = {}
): ResolvedWatchedEntry[] =>
    [...entries].sort(compareWatched).map((entry) => resolveWatchedEntry(entry, sources));

/**
 * `2026-08-09` → `Aug 9, 2026`.
 *
 * Formatted from the parts rather than through `new Date('2026-08-09')`, which
 * parses as UTC midnight and renders as the *previous* day for anyone west of
 * Greenwich — the club is in the US, so that would be wrong for every entry.
 */
export const formatWatchDate = (watchDate: string): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(watchDate);
    if (!match) return watchDate;

    const [, year, month, day] = match;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (Number.isNaN(date.getTime())) return watchDate;

    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

/** The club's `7.5d` convention, for a score that may have a qualifier or be unset. */
export const formatWatchedScore = (entry: {
    score: number | null;
    scoreQualifier: string | null;
}): string | null => (entry.score === null ? null : `${entry.score}${entry.scoreQualifier ?? ''}`);

/**
 * The whole number a score counts under in a log's score spread: a 7.5 is a 7,
 * as the scale's labels read. Clamped to the scale so a stray value still lands
 * in a bar.
 */
export const scoreBucket = (score: number): number =>
    Math.min(MAX_SCORE, Math.max(1, Math.floor(score)));

/** The decade a film came out in (`1961` → `1960`), or null when its year is unknown. */
export const entryDecade = (entry: { year: string | null }): number | null => {
    const match = /^(\d{4})/.exec(entry.year ?? '');
    return match ? Math.floor(Number(match[1]) / 10) * 10 : null;
};

/** A narrowing of a member's log by the bars of its rail. Null is "any". */
export interface WatchedFilter {
    /** A {@link scoreBucket}: entries scored from this up to the next whole number. */
    score: number | null;
    /** An {@link entryDecade}. */
    decade: number | null;
    /** Only films a Criterion Closet guest took; see `filterWatched`'s `isClosetPick`. */
    closet: boolean;
    /**
     * Only films on one of these services (`FREE_STREAM` for any free one).
     * Empty is any. See {@link matchesStream}.
     */
    streaming: readonly string[];
}

export const NO_WATCHED_FILTER: WatchedFilter = {
    score: null,
    decade: null,
    closet: false,
    streaming: [],
};

export const isWatchedFiltered = (filter: WatchedFilter): boolean =>
    filter.score !== null || filter.decade !== null || filter.closet || filter.streaming.length > 0;

/**
 * The entries matching every part of the filter that is set, in their given
 * order. `isClosetPick` answers the closet part; without it, the closet part is
 * ignored rather than emptying the log while the closet file loads.
 */
export const filterWatched = <
    T extends {
        imdbID: string;
        score: number | null;
        year: string | null;
        streamFacts?: StreamFacts;
    },
>(
    entries: T[],
    filter: WatchedFilter,
    isClosetPick?: (imdbID: string) => boolean
): T[] => {
    const streaming = new Set(filter.streaming);
    return entries.filter(
        (entry) =>
            (filter.score === null ||
                (entry.score !== null && scoreBucket(entry.score) === filter.score)) &&
            (filter.decade === null || entryDecade(entry) === filter.decade) &&
            (!filter.closet || !isClosetPick || isClosetPick(entry.imdbID)) &&
            (streaming.size === 0 ||
                (entry.streamFacts !== undefined && matchesStream(entry.streamFacts, streaming)))
    );
};
