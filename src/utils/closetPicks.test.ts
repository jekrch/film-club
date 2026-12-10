import {
    formatClosetVisitDate,
    loadClosetPicks,
    rankClosetCrossovers,
    resolveClosetPicks,
} from './closetPicks';
import type { ClosetPicksFile } from '../types/closetPicks';

const data: ClosetPicksFile = {
    source: { dateModified: '2026-11-20' },
    films: {
        tt0000001: {
            cpId: '150',
            visits: [
                { id: '419' },
                { id: '1008', via: 'Essential Fellini' },
                { id: '9999' }, // no record: skipped
                { id: '500' },
            ],
        },
        tt0000002: null,
        tt0000003: { cpId: '740', visits: [] },
    },
    visits: {
        '419': { guests: 'Joanna Hogg', date: '2018-02-27', youtube: 'd1BCAKfsoDk' },
        '1008': {
            guests: 'Isaac Mizrahi',
            date: '2026-09-09',
            vimeo: '1228166179',
            thumb: 'https://example.com/still.jpg',
        },
        '500': { guests: 'Nobody On Video', date: '2015-06-01' },
    },
};

describe('resolveClosetPicks', () => {
    it('lists direct picks newest first, then box-set picks, each with how to watch it', () => {
        const picks = resolveClosetPicks(data, 'tt0000001')!;

        expect(picks.filmUrl).toBe('https://closet-picks.com/films/150/');
        // Mizrahi is the newest visit, but took the film only in a box set.
        expect(picks.visits.map((v) => v.id)).toEqual(['419', '500', '1008']);

        const [hogg, nobody, mizrahi] = picks.visits;
        expect(hogg).toMatchObject({
            guests: 'Joanna Hogg',
            via: null,
            youtubeKey: 'd1BCAKfsoDk',
            thumbnailUrl: 'https://i.ytimg.com/vi/d1BCAKfsoDk/mqdefault.jpg',
        });
        // Vimeo only: Criterion's still, and the card goes out to Vimeo.
        expect(mizrahi).toMatchObject({
            via: 'Essential Fellini',
            youtubeKey: null,
            thumbnailUrl: 'https://example.com/still.jpg',
            externalUrl: 'https://vimeo.com/1228166179',
        });
        // No video at all: the visit's page on closet-picks.com.
        expect(nobody).toMatchObject({
            thumbnailUrl: null,
            externalUrl: 'https://closet-picks.com/visits/500/',
        });
    });

    it('is null for a film with nothing to show', () => {
        expect(resolveClosetPicks(data, 'tt0000002')).toBeNull(); // not a Criterion film
        expect(resolveClosetPicks(data, 'tt0000003')).toBeNull(); // never taken
        expect(resolveClosetPicks(data, 'tt9999999')).toBeNull(); // not looked up yet
        expect(resolveClosetPicks(data, undefined)).toBeNull();
    });
});

describe('rankClosetCrossovers', () => {
    const file: ClosetPicksFile = {
        source: {},
        films: {
            tt1: { cpId: '1', visits: [{ id: '10' }, { id: '20', via: 'A Set' }, { id: '30' }] },
            tt2: { cpId: '2', visits: [{ id: '10', via: 'B Set' }, { id: '20' }, { id: '40' }] },
            tt3: { cpId: '3', visits: [{ id: '30' }, { id: '99' }] },
            tt4: null,
            // Not a club film: a member logged it.
            tt5: { cpId: '5', visits: [{ id: '40' }, { id: '40' }] },
        },
        visits: {
            '10': { guests: 'Older Two', date: '2016-01-01', youtube: 'abc' },
            '20': { guests: 'Newer Two', date: '2024-01-01' },
            '30': { guests: 'Both Direct', date: '2010-01-01' },
            '40': { guests: 'Just One', date: '2025-01-01' },
        },
    };

    it('ranks by club films taken, then by how many were direct, then the newer visit', () => {
        const ranked = rankClosetCrossovers(file, ['tt1', 'tt2', 'tt3', 'tt4']);

        // 30 took two on their own; 10 and 20 one each, 20 the newer.
        expect(ranked.map((c) => c.visit.id)).toEqual(['30', '20', '10', '40']);
        expect(ranked[1]).toMatchObject({
            directCount: 1,
            // Direct first, whatever order the films came in.
            films: [
                { imdbId: 'tt2', via: null },
                { imdbId: 'tt1', via: 'A Set' },
            ],
            visit: { guests: 'Newer Two', via: null },
        });
    });

    it('can leave box sets out', () => {
        const ranked = rankClosetCrossovers(file, ['tt1', 'tt2', 'tt3', 'tt4'], {
            boxSets: false,
        });

        // 10 and 20 each lose their set, leaving one film apiece, as 40 has.
        expect(ranked.map((c) => [c.visit.id, c.films.length])).toEqual([
            ['30', 2],
            ['40', 1],
            ['20', 1],
            ['10', 1],
        ]);
        expect(ranked.every((c) => c.films.every((film) => film.via === null))).toBe(true);
    });

    it('counts only the films given, and each once', () => {
        const ranked = rankClosetCrossovers(file, ['tt5']);

        expect(ranked).toHaveLength(1);
        expect(ranked[0].films).toEqual([{ imdbId: 'tt5', via: null }]);
        // A visit with no record (99) is skipped, as on the film page.
        expect(rankClosetCrossovers(file, ['tt3']).map((c) => c.visit.id)).toEqual(['30']);
    });
});

describe('formatClosetVisitDate', () => {
    it('keeps a visit on the first of the month in that month', () => {
        // The suite runs in US Central, where midnight UTC is the evening before.
        expect(formatClosetVisitDate('2018-03-01')).toBe('Mar 2018');
        expect(formatClosetVisitDate('2026-09-09')).toBe('Sep 2026');
    });

    it('passes through a date it cannot read', () => {
        expect(formatClosetVisitDate('someday')).toBe('someday');
    });
});

describe('loadClosetPicks', () => {
    it('loads the generated file, in the shape the page reads', async () => {
        const file = await loadClosetPicks();

        expect(typeof file.films).toBe('object');
        expect(typeof file.visits).toBe('object');
        // Every visit a film points at has a record.
        for (const film of Object.values(file.films)) {
            for (const ref of film?.visits ?? []) {
                expect(file.visits[ref.id]).toBeDefined();
            }
        }
    });
});
