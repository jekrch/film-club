import {
    formatScreeningDate,
    formatScreeningTime,
    groupByCity,
    groupByVenue,
    groupScreenings,
    splitScreenings,
} from './screeningUtils';
import { filmData } from '../types/film';
import { filmLists } from '../types/list';
import type { ScreeningsFile } from '../types/screenings';

const club = filmData[0].imdbID;
const listed = filmLists[0].entries.find(
    (entry) => !filmData.some((film) => film.imdbID === entry.imdbID)
)!.imdbID;

const file: ScreeningsFile = {
    venues: {
        vidiots: {
            name: 'Vidiots',
            city: 'los-angeles',
            url: 'https://v',
            address: '1 Main St, Town',
            source: 'calendar',
        },
        heights: {
            name: 'Heights',
            city: 'twin-cities',
            url: 'https://h',
            address: '1 Main St, Town',
            source: 'calendar',
        },
    },
    screenings: [
        { imdbID: club, venue: 'vidiots', start: '2027-01-17T19:00:00-08:00', url: 'https://1' },
        // Earlier on the clock face in LA, but later than the Heights showing.
        { imdbID: club, venue: 'vidiots', start: '2027-01-16T18:30:00-08:00', url: 'https://2' },
        { imdbID: club, venue: 'heights', start: '2027-01-16T19:00:00-06:00', url: 'https://3' },
        { imdbID: club, venue: 'vidiots', start: '2027-01-17T14:00:00-08:00', url: 'https://4' },
        { imdbID: listed, venue: 'heights', start: '2027-01-02T12:00:00-06:00', url: 'https://5' },
        { imdbID: listed, venue: 'heights', start: '2027-01-20T12:00:00-06:00', url: 'https://6' },
        {
            imdbID: 'tt0000000',
            venue: 'heights',
            start: '2027-01-20T12:00:00-06:00',
            url: 'https://7',
        },
    ],
};
const now = new Date('2027-01-02T20:00:00Z');

describe('groupScreenings', () => {
    it('groups by film, venue and day, soonest first, dropping what has started', () => {
        const [first, second] = groupScreenings(file, { now });
        expect(first.imdbID).toBe(club);
        expect(first.runs.map((run) => run.id)).toEqual(['heights', 'vidiots']);
        expect(first.runs[1].days.map((day) => [day.date, day.showings.length])).toEqual([
            ['2027-01-16', 1],
            ['2027-01-17', 2],
        ]);
        expect(second.runs[0].days.map((day) => day.date)).toEqual(['2027-01-20']);
    });

    it('narrows to a city', () => {
        const films = groupScreenings(file, { now, city: 'los-angeles' });
        expect(films).toHaveLength(1);
        expect(films[0].runs.map((run) => run.id)).toEqual(['vidiots']);
    });
});

describe('splitScreenings', () => {
    it('keeps club films apart from logged and listed ones, and drops strays', () => {
        const entry = {
            imdbID: listed,
            watchDate: '2026-01-01',
            score: null,
            scoreQualifier: null,
            blurb: null,
            updatedAt: '',
        };
        const result = splitScreenings(groupScreenings(file, { now }), {
            watched: { Jacob: [entry], Andy: [] },
            lists: filmLists,
        });
        expect(result.club.map((film) => film.imdbID)).toEqual([club]);
        expect(result.offDocket.map((film) => film.imdbID)).toEqual([listed]);
        expect(result.offDocket[0].loggedBy).toEqual(['Jacob']);
        expect(result.offDocket[0].lists).toContain(filmLists[0]);
        expect(result.offDocket[0].wash).not.toBeNull();

        const image = 'https://example.com/mine.jpg';
        const own = splitScreenings(groupScreenings(file, { now }), {
            watched: { Jacob: [{ ...entry, image }] },
            lists: [],
        });
        expect(own.offDocket[0].wash).toEqual({ url: image, kind: 'still' });
    });
});

it('lists the Heights, then the Main, then Alamo, leaving other cities soonest first', () => {
    const at = (id: string, city: 'twin-cities' | 'los-angeles', day: string) => ({
        venue: { ...file.venues.heights, name: id, city },
        screening: { imdbID: club, venue: id, start: `2027-01-${day}T12:00:00-06:00`, url: id },
    });
    const all = {
        'alamo-woodbury': at('alamo-woodbury', 'twin-cities', '10'),
        vidiots: at('vidiots', 'los-angeles', '11'),
        'main-cinema': at('main-cinema', 'twin-cities', '12'),
        aero: at('aero', 'los-angeles', '13'),
        heights: at('heights', 'twin-cities', '14'),
    };
    const [{ runs }] = groupScreenings(
        {
            venues: Object.fromEntries(Object.entries(all).map(([id, { venue }]) => [id, venue])),
            screenings: Object.values(all).map(({ screening }) => screening),
        },
        { now }
    );
    expect(groupByCity(runs).map(([city, list]) => [city, list.map(({ id }) => id)])).toEqual([
        ['twin-cities', ['heights', 'main-cinema', 'alamo-woodbury']],
        ['los-angeles', ['vidiots', 'aero']],
    ]);
});

it('turns club screenings around by theater, next showing first', () => {
    const { club: films } = splitScreenings(groupScreenings(file, { now }), {
        watched: {},
        lists: [],
    });
    const programs = groupByVenue(films);
    expect(programs.map(({ id }) => id)).toEqual(['heights', 'vidiots']);
    expect(programs[1].films.map(({ film, days }) => [film.imdbID, days.length])).toEqual([
        [club, 2],
    ]);
});

it("prints the venue's own date and clock", () => {
    expect(formatScreeningDate('2027-01-17T19:00:00-08:00')).toBe('Sun, Jan 17');
    expect(formatScreeningTime('2027-01-17T19:00:00-08:00')).toBe('7:00 pm');
    expect(formatScreeningTime('2027-01-17T00:05:00-08:00')).toBe('12:05 am');
    expect(formatScreeningTime('2027-01-17T12:00:00-08:00')).toBe('12:00 pm');
});
