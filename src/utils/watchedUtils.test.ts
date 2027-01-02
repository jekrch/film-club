import {
    NO_WATCHED_FILTER,
    compareWatched,
    entryDecade,
    filterWatched,
    formatWatchDate,
    formatWatchedScore,
    getWatchedForMember,
    isWatchedFiltered,
    resolveWatchedEntries,
    resolveWatchedEntry,
    scoreBucket,
    type WatchedDataSources,
} from './watchedUtils';
import type { WatchedEntry, WatchedLog } from '../types/watched';
import { makeFilm } from '../test-utils/factories';

const entry = (overrides: Partial<WatchedEntry> = {}): WatchedEntry => ({
    imdbID: 'tt1000000',
    watchDate: '2026-08-09',
    score: null,
    scoreQualifier: null,
    blurb: null,
    updatedAt: '2026-08-09T12:00:00Z',
    ...overrides,
});

const clubFilm = makeFilm({
    imdbID: 'tt0107653',
    title: 'Naked',
    year: '1993',
    poster: 'club.jpg',
});

const sources = (watched: WatchedLog): WatchedDataSources => ({
    watched,
    films: [clubFilm],
    summaries: {
        tt2000000: {
            imdbID: 'tt2000000',
            title: 'A Cached Film',
            year: '1985',
            poster: 'cached.jpg',
            streamOffers: [
                { url: 'https://tubitv.com/movies/1/a-cached-film?start=true', kind: 'free' },
                { url: 'https://www.amazon.com/gp/video/detail/x', kind: 'rent', price: '$3.99' },
            ],
        },
    },
});

describe('getWatchedForMember', () => {
    const log: WatchedLog = {
        Jacob: [
            entry({ imdbID: 'tt1000001', watchDate: '2026-07-01' }),
            entry({ imdbID: 'tt1000002', watchDate: '2026-08-09' }),
        ],
    };

    it('returns the log newest watch first, whatever order it is stored in', () => {
        expect(getWatchedForMember('Jacob', sources(log)).map((e) => e.imdbID)).toEqual([
            'tt1000002',
            'tt1000001',
        ]);
    });

    it('matches the owner case-insensitively', () => {
        expect(getWatchedForMember('jacob', sources(log))).toHaveLength(2);
        expect(getWatchedForMember('  JACOB  ', sources(log))).toHaveLength(2);
    });

    it('is empty for a member with no log, and for no member at all', () => {
        expect(getWatchedForMember('Andy', sources(log))).toEqual([]);
        expect(getWatchedForMember(undefined, sources(log))).toEqual([]);
        expect(getWatchedForMember('   ', sources(log))).toEqual([]);
    });

    it('does not hand out the stored array to be mutated', () => {
        const result = getWatchedForMember('Jacob', sources(log));
        result.pop();
        expect(getWatchedForMember('Jacob', sources(log))).toHaveLength(2);
    });
});

describe('compareWatched', () => {
    it('breaks a same-day tie on id, so the order is total', () => {
        // Two films watched the same day must not swap places between renders.
        const a = entry({ imdbID: 'tt0000002', watchDate: '2026-08-09' });
        const b = entry({ imdbID: 'tt0000001', watchDate: '2026-08-09' });
        expect([a, b].sort(compareWatched).map((e) => e.imdbID)).toEqual([
            'tt0000001',
            'tt0000002',
        ]);
    });
});

describe('resolveWatchedEntry', () => {
    it('resolves a club film and exposes it as the crossover', () => {
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt0107653' }), sources({}));
        expect(resolved.title).toBe('Naked');
        expect(resolved.poster).toBe('club.jpg');
        expect(resolved.clubFilm).toBe(clubFilm);
    });

    it('keeps the member’s own score on a club film rather than the club’s', () => {
        // The whole point of allowing the overlap: these two ratings are
        // independent, and nothing here may read one for the other.
        const resolved = resolveWatchedEntry(
            entry({ imdbID: 'tt0107653', score: 8, blurb: 'Mine alone.' }),
            sources({})
        );
        expect(resolved.score).toBe(8);
        expect(resolved.blurb).toBe('Mine alone.');
    });

    it('lists the member’s own stream first, then the film’s', () => {
        const mine = 'https://www.netflix.com/title/1';
        const urls = (imdbID: string, streamUrl?: string) =>
            resolveWatchedEntry(entry({ imdbID, streamUrl }), sources({})).streamOptions.map(
                (option) => option.url
            );
        expect(urls('tt2000000', mine)).toEqual([
            mine,
            'https://tubitv.com/movies/1/a-cached-film?start=true',
            'https://www.amazon.com/gp/video/detail/x',
        ]);
        expect(urls('tt2000000')).toHaveLength(2);
        // A club film lists its own link, as its page does.
        expect(urls('tt0107653')).toEqual(['https://www.criterionchannel.com/videos/naked']);
        expect(urls('tt3000000')).toEqual([]);
    });

    it('falls back to the summary cache, with no club film attached', () => {
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt2000000' }), sources({}));
        expect(resolved.title).toBe('A Cached Film');
        expect(resolved.clubFilm).toBeUndefined();
    });

    it('shows the member’s own poster over the film’s, club film included', () => {
        // Their private record of a viewing, so their artwork stands — and it
        // says nothing about the club's copy, which lives in films.json.
        const resolved = resolveWatchedEntry(
            entry({ imdbID: 'tt0107653', posterImage: 'mine.jpg' }),
            sources({})
        );
        expect(resolved.poster).toBe('mine.jpg');
        expect(resolved.clubFilm).toBe(clubFilm);
        expect(clubFilm.poster).toBe('club.jpg');

        expect(
            resolveWatchedEntry(
                entry({ imdbID: 'tt2000000', posterImage: 'mine.jpg' }),
                sources({})
            ).poster
        ).toBe('mine.jpg');
    });

    it('is the only artwork an unenriched entry has', () => {
        const resolved = resolveWatchedEntry(
            entry({ imdbID: 'tt9999999', posterImage: 'mine.jpg' }),
            sources({})
        );
        expect(resolved).toMatchObject({ title: null, poster: 'mine.jpg' });
    });

    it('degrades to a placeholder for an id nothing knows yet', () => {
        // A film logged a minute ago has not been through the CI enrichment step.
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt9999999' }), sources({}));
        expect(resolved).toMatchObject({ title: null, year: null, poster: null });
        expect(resolved.clubFilm).toBeUndefined();
    });
});

describe('resolveWatchedEntries', () => {
    it('resolves in watch order', () => {
        const resolved = resolveWatchedEntries(
            [
                entry({ imdbID: 'tt2000000', watchDate: '2026-01-01' }),
                entry({ imdbID: 'tt0107653', watchDate: '2026-06-01' }),
            ],
            sources({})
        );
        expect(resolved.map((e) => e.title)).toEqual(['Naked', 'A Cached Film']);
    });
});

describe('formatWatchDate', () => {
    it('formats in the local calendar, not UTC', () => {
        // `new Date('2026-08-09')` is UTC midnight, which renders as the 8th
        // anywhere west of Greenwich — wrong for every entry the club logs.
        expect(formatWatchDate('2026-08-09')).toBe('Aug 9, 2026');
    });

    it('passes anything unparseable straight through', () => {
        expect(formatWatchDate('sometime in 2026')).toBe('sometime in 2026');
    });
});

describe('formatWatchedScore', () => {
    it('renders the club’s qualifier convention and nothing for an unset score', () => {
        expect(formatWatchedScore({ score: 7.5, scoreQualifier: 'd' })).toBe('7.5d');
        expect(formatWatchedScore({ score: 8, scoreQualifier: null })).toBe('8');
        expect(formatWatchedScore({ score: null, scoreQualifier: null })).toBeNull();
    });
});

describe('resolveWatchedEntry runtime', () => {
    it('reads it from the club film or the summary cache, and is null without one', () => {
        const withRuntimes: WatchedDataSources = {
            films: [makeFilm({ imdbID: 'tt0107653', runtime: '131 min' })],
            summaries: {
                tt2000000: {
                    imdbID: 'tt2000000',
                    title: 'A Cached Film',
                    year: '1985',
                    poster: null,
                    runtime: '90 min',
                },
            },
        };
        const runtimeOf = (imdbID: string) =>
            resolveWatchedEntry(entry({ imdbID }), withRuntimes).runtime;
        expect(runtimeOf('tt0107653')).toBe('131 min');
        expect(runtimeOf('tt2000000')).toBe('90 min');
        expect(runtimeOf('tt9999999')).toBeNull();
    });
});

describe('resolveWatchedEntry trailers', () => {
    const trailerSources = (): WatchedDataSources => ({
        watched: {},
        films: [makeFilm({ imdbID: 'tt0107653', title: 'Naked', trailerKey: 'CLUBTRAILER' })],
        summaries: {
            tt2000000: {
                imdbID: 'tt2000000',
                title: 'A Cached Film',
                year: '1985',
                poster: 'cached.jpg',
                trailerKey: 'CACHETRAILER',
            },
        },
    });

    it("plays the film's own trailer, from whichever source knew it", () => {
        expect(
            resolveWatchedEntry(entry({ imdbID: 'tt0107653' }), trailerSources()).resolvedTrailerKey
        ).toBe('CLUBTRAILER');
        expect(
            resolveWatchedEntry(entry({ imdbID: 'tt2000000' }), trailerSources()).resolvedTrailerKey
        ).toBe('CACHETRAILER');
    });

    it("plays the member's own link over it, and nothing when they hid it", () => {
        const own = entry({ imdbID: 'tt0107653', trailerKey: 'dQw4w9WgXcQ' });
        expect(resolveWatchedEntry(own, trailerSources()).resolvedTrailerKey).toBe('dQw4w9WgXcQ');
        expect(
            resolveWatchedEntry({ ...own, hideTrailer: true }, trailerSources()).resolvedTrailerKey
        ).toBeNull();
    });

    it('leaves the stored override alone, so an editor seeded from it stays honest', () => {
        // The row's editor writes `trailerKey`; a resolved entry that overwrote
        // it with the film's key would turn "inherit" into an override on the
        // next save.
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt0107653' }), trailerSources());
        expect(resolved.trailerKey).toBeUndefined();
        expect(resolved.resolvedTrailerKey).toBe('CLUBTRAILER');
    });
});

describe('resolveWatchedEntry details', () => {
    const detailed = (): WatchedDataSources => ({
        watched: {},
        films: [clubFilm],
        summaries: {
            tt2000000: {
                imdbID: 'tt2000000',
                title: 'A Cached Film',
                year: '1985',
                poster: 'cached.jpg',
                plot: 'A summary of it.',
                backdropImages: ['still-1.jpg'],
            },
        },
    });

    it('carries the cache film’s panel content and scene art', () => {
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt2000000' }), detailed());
        expect(resolved.details?.plot).toBe('A summary of it.');
        expect(resolved.backdropImages).toEqual(['still-1.jpg']);
    });

    it('leaves a club film’s art to its own record', () => {
        // `clubFilm` is the crossover the frame source already reads backdrops
        // from; duplicating them here would give the wash the same image twice.
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt0107653' }), detailed());
        expect(resolved.backdropImages).toEqual([]);
        expect(resolved.clubFilm).toBe(clubFilm);
    });

    it('has no panel for a film nothing knows yet', () => {
        expect(resolveWatchedEntry(entry({ imdbID: 'tt9999999' }), detailed()).details).toBeNull();
    });
});

describe('watched filters', () => {
    let rowCount = 0;
    const row = (score: number | null, year: string | null) => ({
        imdbID: `tt${String(++rowCount).padStart(7, '0')}`,
        score,
        year,
    });

    it('buckets a score under its whole number, within the scale', () => {
        expect(scoreBucket(7.5)).toBe(7);
        expect(scoreBucket(7)).toBe(7);
        expect(scoreBucket(0.5)).toBe(1);
        expect(scoreBucket(9)).toBe(9);
        expect(scoreBucket(12)).toBe(9);
    });

    it('reads a decade from the start of the year, or none', () => {
        expect(entryDecade({ year: '1961' })).toBe(1960);
        expect(entryDecade({ year: '2019–2021' })).toBe(2010);
        expect(entryDecade({ year: null })).toBeNull();
        expect(entryDecade({ year: 'N/A' })).toBeNull();
    });

    it('keeps everything when nothing is set', () => {
        const rows = [row(7, '1961'), row(null, null)];
        expect(isWatchedFiltered(NO_WATCHED_FILTER)).toBe(false);
        expect(filterWatched(rows, NO_WATCHED_FILTER)).toEqual(rows);
    });

    it('matches every part that is set, and drops unscored rows from a score filter', () => {
        const rows = [row(7, '1961'), row(7.5, '1975'), row(6, '1968'), row(null, '1964')];
        expect(filterWatched(rows, { ...NO_WATCHED_FILTER, score: 7 })).toEqual([rows[0], rows[1]]);
        expect(filterWatched(rows, { ...NO_WATCHED_FILTER, decade: 1960 })).toEqual([
            rows[0],
            rows[2],
            rows[3],
        ]);
        expect(
            filterWatched(rows, { score: 7, decade: 1960, closet: false, streaming: [] })
        ).toEqual([rows[0]]);
        expect(isWatchedFiltered({ ...NO_WATCHED_FILTER, score: 7 })).toBe(true);
    });

    it('narrows to closet picks when told which they are, and waits when not', () => {
        const rows = [row(7, '1961'), row(6, '1975'), row(null, '1964')];
        const closet = { ...NO_WATCHED_FILTER, closet: true };
        const taken = new Set([rows[1].imdbID]);
        expect(isWatchedFiltered(closet)).toBe(true);
        expect(filterWatched(rows, closet, (id) => taken.has(id))).toEqual([rows[1]]);
        expect(filterWatched(rows, closet)).toEqual(rows);
        expect(filterWatched(rows, NO_WATCHED_FILTER, () => false)).toEqual(rows);
    });

    it('narrows to films on any chosen service, Free meaning any free one', () => {
        const rows = [
            { ...row(7, '1961'), streamFacts: { services: ['Tubi', 'Max'], free: true } },
            { ...row(6, '1975'), streamFacts: { services: ['Netflix'], free: false } },
            { ...row(8, '1980'), streamFacts: { services: [], free: false } },
            row(5, '1990'),
        ];
        const by = (...streaming: string[]) => ({ ...NO_WATCHED_FILTER, streaming });
        expect(isWatchedFiltered(by('Max'))).toBe(true);
        expect(filterWatched(rows, by('Max'))).toEqual([rows[0]]);
        expect(filterWatched(rows, by('Free'))).toEqual([rows[0]]);
        expect(filterWatched(rows, by('Max', 'Netflix'))).toEqual([rows[0], rows[1]]);
        expect(filterWatched(rows, by())).toEqual(rows);
    });

    it('resolves where a logged film streams, including services the index names by host', () => {
        const resolved = resolveWatchedEntry(entry({ imdbID: 'tt4000000' }), {
            watched: {},
            films: [clubFilm],
            summaries: {
                tt4000000: {
                    imdbID: 'tt4000000',
                    title: 'Indexed',
                    year: '1970',
                    poster: null,
                    streamOffers: [{ url: 'https://tubitv.com/movies/9', kind: 'free' }],
                    streamServices: ['play.hbomax.com', 'tv.apple.com'],
                },
            },
        });
        expect(resolved.streamFacts).toEqual({
            services: ['Tubi', 'Max', 'Apple TV'],
            free: true,
        });
        // A club film's own link counts too.
        expect(
            resolveWatchedEntry(entry({ imdbID: 'tt0107653' }), sources({})).streamFacts
        ).toEqual({ services: ['Criterion Channel'], free: false });
    });
});
