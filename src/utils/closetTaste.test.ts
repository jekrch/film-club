import type { ClosetPicksFile } from '../types/closetPicks';
import type { Film } from '../types/film';
import type { WatchedEntry } from '../types/watched';
import { matchClosetTaste, memberScores } from './closetTaste';

const data: ClosetPicksFile = {
    source: {},
    films: {
        ttA: { cpId: '1', visits: [{ id: '10' }, { id: '20' }, { id: '30' }] },
        ttB: { cpId: '2', visits: [{ id: '10' }, { id: '20', via: 'A Box Set' }] },
        ttC: { cpId: '3', visits: [{ id: '20' }, { id: '31' }] },
        ttD: { cpId: '4', visits: [{ id: '10' }, { id: '30' }] },
        ttLow: { cpId: '5', visits: [{ id: '10' }, { id: '20' }, { id: '30' }] },
        ttNone: null,
    },
    visits: {
        '10': { guests: 'Guest Ten', date: '2020-01-01', youtube: 'ten' },
        '20': { guests: 'Guest Twenty', date: '2021-01-01', vimeo: '20' },
        // One guest, two visits: counted as one.
        '30': { guests: 'Returning Guest', date: '2019-01-01', youtube: 'old' },
        '31': { guests: 'Returning Guest', date: '2024-06-01', youtube: 'new' },
    },
};

const scores = (entries: Record<string, number>) => new Map(Object.entries(entries));

describe('matchClosetTaste', () => {
    it('lists guests who took two or more of the films scored 7 or higher', () => {
        const matches = matchClosetTaste(
            data,
            scores({ ttA: 9, ttB: 7, ttC: 8, ttD: 7.5, ttLow: 6.5, ttNone: 10 })
        );

        expect(Object.fromEntries(matches.map((m) => [m.guests, m.films.length]))).toEqual({
            'Guest Ten': 3, // A, B, D; ttLow is below the bar
            'Returning Guest': 3, // A and D on one visit, C on the other
            'Guest Twenty': 3, // A and C, and B in a set
        });
        // The member's favorites first.
        const ten = matches.find((m) => m.guests === 'Guest Ten')!;
        expect(ten.films.map((f) => f.imdbId)).toEqual(['ttA', 'ttD', 'ttB']);
    });

    it('merges a returning guest’s visits and plays the newest', () => {
        const returning = matchClosetTaste(data, scores({ ttA: 8, ttC: 8, ttD: 8 })).find(
            (m) => m.guests === 'Returning Guest'
        )!;

        expect(returning.films).toHaveLength(3);
        expect(returning.visitCount).toBe(2);
        expect(returning.visit.youtubeKey).toBe('new');
    });

    it('counts a box-set pick, but breaks a tie on films taken on their own', () => {
        // Ten took A and B; Twenty took A, and B only in a set.
        const matches = matchClosetTaste(data, scores({ ttA: 8, ttB: 8 }));

        expect(matches.map((m) => [m.guests, m.films.length, m.directCount])).toEqual([
            ['Guest Ten', 2, 2],
            ['Guest Twenty', 2, 1],
        ]);
        expect(matches[1].films.find((f) => f.imdbId === 'ttB')?.via).toBe('A Box Set');
    });

    it('counts a box set once, however many of the films are in it', () => {
        const sets: ClosetPicksFile = {
            source: {},
            films: {
                ttX: { cpId: '1', visits: [{ id: '1', via: 'Big Set' }, { id: '2' }] },
                ttY: { cpId: '2', visits: [{ id: '1', via: 'Big Set' }, { id: '2' }] },
                ttZ: { cpId: '3', visits: [{ id: '1', via: 'Big Set' }] },
            },
            visits: {
                '1': { guests: 'Took The Set', date: '2024-01-01' },
                '2': { guests: 'Chose Two', date: '2020-01-01' },
            },
        };
        const matches = matchClosetTaste(sets, scores({ ttX: 8, ttY: 8, ttZ: 8 }), {
            minShared: 1,
        });

        expect(matches.map((m) => [m.guests, m.pickCount, m.films.length])).toEqual([
            ['Chose Two', 2, 2],
            ['Took The Set', 1, 3],
        ]);
        // And one set alone is not enough to be listed.
        expect(
            matchClosetTaste(sets, scores({ ttX: 8, ttY: 8, ttZ: 8 })).map((m) => m.guests)
        ).toEqual(['Chose Two']);
    });

    it('breaks a remaining tie on the member’s scores for the shared films', () => {
        // Ten (A, B, D) and Returning (A, C, D) each took three on their own;
        // Returning took the one the member loved most.
        const matches = matchClosetTaste(data, scores({ ttA: 8, ttB: 7, ttC: 10, ttD: 8 }));
        expect(matches.map((m) => m.guests)).toEqual([
            'Returning Guest',
            'Guest Ten',
            'Guest Twenty', // three as well, but one only in a set
        ]);
    });

    it('can leave box sets out', () => {
        // Twenty took B only in a set, which leaves them one film: not enough.
        const matches = matchClosetTaste(data, scores({ ttA: 8, ttB: 8 }), { boxSets: false });
        expect(matches.map((m) => [m.guests, m.pickCount])).toEqual([['Guest Ten', 2]]);
    });

    it('needs two films in common', () => {
        expect(matchClosetTaste(data, scores({ ttA: 10 }))).toEqual([]);
    });
});

describe('memberScores', () => {
    const films = [
        {
            imdbID: 'ttA',
            movieClubInfo: {
                clubRatings: [
                    { user: 'jacob', score: 6, blurb: null },
                    { user: 'andy', score: 9, blurb: null },
                ],
            },
        },
        { imdbID: 'ttB', movieClubInfo: { clubRatings: [{ user: 'jacob', score: null }] } },
    ] as unknown as Film[];
    const watched = [
        { imdbID: 'ttA', score: 9 },
        { imdbID: 'ttB', score: 8 },
        { imdbID: 'ttC', score: null },
    ] as WatchedEntry[];

    it('takes the club score over the watch log, and the log for the rest', () => {
        expect(memberScores('Jacob', films, watched)).toEqual(
            new Map([
                ['ttA', 6],
                ['ttB', 8],
            ])
        );
    });
});
