import { formatClosetVisitDate, loadClosetPicks, resolveClosetPicks } from './closetPicks';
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
    it('lists a film’s visits newest first, each with how to watch it', () => {
        const picks = resolveClosetPicks(data, 'tt0000001')!;

        expect(picks.filmUrl).toBe('https://closet-picks.com/films/150/');
        expect(picks.visits.map((v) => v.id)).toEqual(['1008', '419', '500']);

        const [mizrahi, hogg, nobody] = picks.visits;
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
