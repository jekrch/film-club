/**
 * The data files the site fetches at runtime rather than bundles, generated
 * from `src/assets`.
 *
 * Two callers, one source of truth:
 *
 * - `liveData` in `vite.config.ts` emits these into every build under `data/`
 *   and serves them from the dev server.
 * - `scripts/writeLiveData.ts`, run by `.github/workflows/data-deploy.yml`,
 *   writes them straight onto the `gh-pages` branch for a commit that changed
 *   only a watch log, so that commit needs no build at all.
 *
 * Both have to agree byte for byte, which is why neither builds these itself.
 *
 * Node built-ins only: the data workflow runs this with Bun and no
 * `bun install`, so it can't import a package.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The fields of a `listFilms.json` summary that a row needs before anyone opens
 * it: what it is (title, year, poster), the trailer button, and the little the
 * collapsed row prints. Everything else (plot, cast, crew, ratings, tagline,
 * the full set of stills) is in the per-film file, fetched when the row's
 * details panel opens.
 *
 * Measured on the November 2026 cache: about 3.8 KB a film in full, about
 * 0.5 KB in this form. Add a field here only if a row draws it closed.
 */
const INDEX_FIELDS = [
    'imdbID',
    'title',
    'year',
    'poster',
    'runtime',
    'genre',
    'director',
    'trailerKey',
] as const;

/**
 * How many stills the index keeps. The collapsed row washes the first behind
 * itself, and the banner collages pick at random among a film's stills, so a
 * few keep them varied. The panel's stills strip shows the full set, from the
 * per-film file.
 */
const INDEX_STILLS = 3;

/**
 * How many of a film's streaming offers the index keeps: the best one, which is
 * all a closed row needs. Offers are stored free first, so the first says both
 * whether the row has a Stream pill and whether the pill can say "Free"; it is
 * also the one the watch-along opens. The full list is in the per-film file,
 * fetched when the pill is opened. Every offer is ~110 bytes on every visit.
 */
const INDEX_STREAM_OFFERS = 1;

/** IMDb ids become file names, so only ones of that shape are written. */
const IMDB_ID = /^tt\d{7,10}$/;

type Summary = Record<string, unknown>;

/** One summary cut down to what the bundle and `films/index.json` carry. */
export function slimSummary(summary: Summary): Summary {
    const slim: Summary = {};
    for (const field of INDEX_FIELDS) {
        if (field in summary) slim[field] = summary[field];
    }
    const stills = summary.backdropImages;
    if (Array.isArray(stills) && stills.length > 0) {
        slim.backdropImages = stills.slice(0, INDEX_STILLS);
    }
    // An empty list is kept: it means "looked, nothing streams it".
    const offers = summary.streamOffers;
    if (Array.isArray(offers)) {
        slim.streamOffers = offers.slice(0, INDEX_STREAM_OFFERS);
        // Where the rest are, by host alone, for the filters: a log narrowed to
        // "Max" has to know a film is on Max without the Max link itself.
        const hosts = offers.slice(INDEX_STREAM_OFFERS).flatMap((offer) => {
            const url = (offer as { url?: unknown } | null)?.url;
            if (typeof url !== 'string') return [];
            try {
                return [new URL(url).hostname.replace(/^www\./, '')];
            } catch {
                return [];
            }
        });
        if (hosts.length > 0) slim.streamServices = hosts;
    }
    return slim;
}

/** The whole cache, slimmed. Keys keep the file's (sorted) order. */
export function slimIndex(cache: Record<string, Summary>): Record<string, Summary> {
    return Object.fromEntries(
        Object.entries(cache).map(([imdbID, summary]) => [imdbID, slimSummary(summary)])
    );
}

/**
 * What the bundle keeps of `persons.json`: for everyone TMDb has a birthday for,
 * their name, headshot and dates. That is all the retrospective's age match
 * reads (`ageTwin` in `src/utils/retrospectiveUtils.ts`), and it skips anyone
 * without a birthday. Biographies, most of the file, are in the per-person
 * files, fetched when the credits dialog opens.
 */
const PERSON_FIELDS = ['name', 'profileUrl', 'birthday', 'deathday'] as const;

/** TMDb ids become file names, so only ones of that shape are written. */
const TMDB_ID = /^\d{1,10}$/;

type Person = Record<string, unknown>;

/** `persons.json` cut down to the bundle's {@link PERSON_FIELDS}. Keys keep the file's order. */
export function slimPersons(persons: Record<string, Person>): Record<string, Person> {
    const slim: Record<string, Person> = {};
    for (const [id, person] of Object.entries(persons)) {
        if (!person?.birthday) continue;
        const kept: Person = {};
        for (const field of PERSON_FIELDS) {
            if (person[field] != null) kept[field] = person[field];
        }
        slim[id] = kept;
    }
    return slim;
}

/**
 * A member's display name as a file name: `Jacob` → `jacob`.
 *
 * The same rule as the worker's `slugify` (`worker/src/validate.ts`), which
 * names the file it commits, and `memberSlug` in `src/types/watched.ts`, which
 * names the file the site fetches. `src/types/watched.test.ts` checks all three
 * agree.
 */
export function memberSlug(name: string): string {
    return name
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The runtime data files under `data/`, as path → content.
 *
 * - `films/index.json`: the slim index. The bundle carries the same thing,
 *   built from the same function; this copy exists for films logged since the
 *   last full build, which a watch-log deploy publishes here and nowhere else.
 * - `films/<imdbID>.json`: one full summary each, for a row's details panel.
 * - `watched/<member>.json`: one log per club member, including an empty one
 *   for each member who has never logged anything, so the site can fetch any
 *   member's log without a 404.
 * - `persons/<tmdbId>.json`: one person's whole `persons.json` record, for the
 *   credits dialog. `persons.json` only changes in a commit that also gets a
 *   full build, so `data-deploy.yml` leaves these as that build published them.
 * - `watchalongs/<imdbID>/<member>.json`: one published watch-along track each,
 *   and `watchalongs/index.json`, which says who has a track for which film
 *   without the cues, so a film page or a wall row can show it cheaply.
 * - `screenings.json`: upcoming screenings near the club, which
 *   `sync-screenings.yml` also publishes daily on its own.
 * - `reactions/custom.json`: the club's uploaded reaction library. Its images
 *   need a full build to be served, so like `persons/` this only changes with
 *   one.
 *
 * Throws on a malformed input file: a build or a data deploy that published a
 * half-read log would be worse than one that fails.
 */
export function liveDataFiles(assetsDir: string): Map<string, string> {
    const files = new Map<string, string>();

    const cache = readJson(join(assetsDir, 'listFilms.json'));
    if (typeof cache !== 'object' || cache === null || Array.isArray(cache)) {
        throw new Error('listFilms.json: expected an object keyed by IMDb id');
    }
    const summaries = cache as Record<string, Summary>;
    files.set('films/index.json', JSON.stringify(slimIndex(summaries)));
    for (const [imdbID, summary] of Object.entries(summaries)) {
        if (IMDB_ID.test(imdbID)) files.set(`films/${imdbID}.json`, JSON.stringify(summary));
    }

    const persons = readJson(join(assetsDir, 'persons.json'));
    if (typeof persons !== 'object' || persons === null || Array.isArray(persons)) {
        throw new Error('persons.json: expected an object keyed by TMDb id');
    }
    for (const [id, person] of Object.entries(persons)) {
        if (TMDB_ID.test(id)) files.set(`persons/${id}.json`, JSON.stringify(person));
    }

    const watchedDir = join(assetsDir, 'watched');
    const logs = existsSync(watchedDir)
        ? readdirSync(watchedDir).filter((name) => /^[a-z0-9-]+\.json$/.test(name))
        : [];
    for (const name of logs) {
        const entries = readJson(join(watchedDir, name));
        if (!Array.isArray(entries)) throw new Error(`watched/${name}: expected an array`);
        files.set(`watched/${name}`, JSON.stringify(entries));
    }

    const club = readJson(join(assetsDir, 'club.json'));
    if (!Array.isArray(club)) throw new Error('club.json: expected an array');
    for (const member of club as { name?: unknown }[]) {
        if (typeof member?.name !== 'string') continue;
        const path = `watched/${memberSlug(member.name)}.json`;
        if (!files.has(path)) files.set(path, '[]');
    }

    const index: Record<string, WatchAlongIndexEntry[]> = {};
    const watchDir = join(assetsDir, 'watchalongs');
    const memberDirs = existsSync(watchDir)
        ? readdirSync(watchDir).filter((name) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
        : [];
    for (const slug of memberDirs) {
        const tracks = readdirSync(join(watchDir, slug)).filter((name) =>
            /^tt\d{7,10}\.json$/.test(name)
        );
        for (const name of tracks) {
            const track = readJson(join(watchDir, slug, name)) as Record<string, unknown>;
            if (typeof track !== 'object' || track === null || !Array.isArray(track.cues)) {
                throw new Error(`watchalongs/${slug}/${name}: expected a track with cues`);
            }
            const imdbID = name.replace(/\.json$/, '');
            files.set(`watchalongs/${imdbID}/${slug}.json`, JSON.stringify(track));
            (index[imdbID] ??= []).push({
                member: String(track.member ?? slug),
                cues: track.cues.length,
                startMark: typeof track.startMark === 'number' ? track.startMark : null,
                source: track.source ?? null,
                updatedAt: String(track.updatedAt ?? ''),
            });
        }
    }
    for (const entries of Object.values(index)) {
        entries.sort((a, b) => a.member.localeCompare(b.member));
    }
    files.set('watchalongs/index.json', JSON.stringify(index));

    const customPath = join(assetsDir, 'customReactions.json');
    const custom = existsSync(customPath) ? readJson(customPath) : { reactions: [] };
    files.set('reactions/custom.json', JSON.stringify(custom));

    const screeningsPath = join(assetsDir, 'screenings.json');
    const screenings = existsSync(screeningsPath)
        ? readJson(screeningsPath)
        : { venues: {}, screenings: [] };
    files.set('screenings.json', JSON.stringify(screenings));

    return files;
}

/** One line of `watchalongs/index.json`: a track, without its cues. */
export interface WatchAlongIndexEntry {
    member: string;
    cues: number;
    startMark: number | null;
    source: unknown;
    updatedAt: string;
}
