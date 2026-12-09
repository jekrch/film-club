import {
    buildClubRetrospective,
    buildMemberRetrospective,
    logFilmsForPeople,
    busiestMonth,
    ageOn,
    ageTwin,
    filmAge,
    leadOf,
    longestWeekStreak,
    memberYears,
    playingThemselves,
    yearsWithData,
    type AgeInput,
    type RetrospectiveSources,
} from './retrospectiveUtils';
import { awardKey } from './trophyUtils';
import { CLUB_YEARS, WELCOMES, type AgeTwinStar } from '../config/retrospective';
import type { ClubRating, Film, PersonInfo } from '../types/film';
import type { FilmListDefinition, ListFilmSummary } from '../types/list';
import { clubThreadId, listThreadId, logThreadId, reviewThreadId } from '../types/responses';
import type { WatchedEntry } from '../types/watched';
import {
    makeClubInfo,
    makeFilm,
    makeMember,
    makeRating,
    makeTrophy,
} from '../test-utils/factories';

// The suite runs in US Central (see jest.config.js), so an instant a few hours
// past midnight UTC on New Year's Day is still the old year here.

const NOW = new Date('2026-11-14T12:00:00Z');

/** Four members' scores, in the order andy, gabe, jacob, joey. */
const four = (andy: number, gabe: number, jacob: number, joey: number): ClubRating[] => [
    makeRating({ user: 'andy', score: andy }),
    makeRating({ user: 'gabe', score: gabe }),
    makeRating({ user: 'jacob', score: jacob }),
    makeRating({ user: 'joey', score: joey }),
];

/** A club film with no stray credits, so the people slides count only what a test sets. */
const film = (
    imdbID: string,
    title: string,
    watchDate: string | null,
    selector: string,
    clubRatings: ClubRating[],
    overrides: Partial<Film> = {}
): Film =>
    makeFilm({
        imdbID,
        title,
        director: '',
        writer: '',
        actors: '',
        movieClubInfo: makeClubInfo({ selector, watchDate, clubRatings }),
        ...overrides,
    });

// --- 2025 ---------------------------------------------------------------

const lastOf2025 = film('tt2500001', 'Last of 2025', '12/31/25', 'Joey', [
    ...four(6, 6, 6, 6),
    // A late review, added in 2026 to a 2025 film: it counts as 2026 writing.
]);
lastOf2025.movieClubInfo!.clubRatings[1] = makeRating({
    user: 'gabe',
    score: 6,
    blurb: 'Came back to this one.',
    blurbAddedAt: '2026-02-01T12:00:00Z',
});
const midOf2025 = film(
    'tt2500002',
    'Mid 2025',
    '06/01/2025',
    'Andy',
    [...four(5, 5, 5, 4).map((r) => (r.user === 'andy' ? { ...r, blurb: 'Old words.' } : r))],
    // Both are back in 2026, on Irma Vep.
    { director: 'Olivier Assayas', actors: 'Jean-Pierre Léaud' }
);

// --- 2026 ---------------------------------------------------------------

const irma = film('tt2600001', 'Irma Vep', '1/2/26', 'Jacob', four(7, 4.5, 7, 7), {
    runtime: '97 min',
    year: '1996',
    country: 'France',
    language: 'French, English',
    director: 'Olivier Assayas',
    actors: 'Maggie Cheung, Jean-Pierre Léaud',
    cast: [
        { name: 'Maggie Cheung', character: 'Maggie' },
        { name: 'Jean-Pierre Léaud', character: 'René Vidal' },
    ],
});
const narcissus = film('tt2600002', 'Black Narcissus', '1/15/26', 'Andy', four(5, 5, 4.5, 7), {
    year: '1947',
    country: 'United Kingdom',
    director: 'Michael Powell, Emeric Pressburger',
});
const fisher = film('tt2600003', 'The Fisher King', '3/24/26', 'Joey', four(7, 8, 7.5, 7), {
    year: '1991',
    director: 'Terry Gilliam',
});
const z = film('tt2600004', 'Z', '6/11/26', 'Andy', four(7, 7, 8, 6.5), {
    year: '1969',
    country: 'France',
    director: 'Costa-Gavras',
    cast: [
        { name: 'Yves Montand', character: 'The Deputy' },
        { name: 'Jane Birkin', character: 'Self / Calamity Jane' },
        { name: 'Jim Lovell', character: 'Self - Narrator (voice)' },
        { name: 'Ramesh Balwani', character: 'Self (archive footage) (uncredited)' },
        { name: 'Charlotte Gainsbourg', character: "Herself - J's Daughter" },
    ],
});
z.movieClubInfo!.trophyNotes = 'Joey gets togetherness trophy';
const odyssey = film(
    'tt2600005',
    'The Odyssey',
    '8/6/26',
    '',
    [
        makeRating({ user: 'andy', score: 6 }),
        makeRating({ user: 'gabe', score: 6.5 }),
        makeRating({ user: 'jacob', score: 3, blurb: 'Too loud.' }),
        makeRating({ user: 'joey', score: 6.5 }),
        makeRating({ user: 'greg', score: 6.8 }),
    ],
    { year: '2026', popcornPod: true }
);
const nadja = film(
    'tt2600006',
    'Nadja',
    '10/13/2026',
    'Jacob',
    [
        makeRating({ user: 'joey', score: 2 }),
        makeRating({ user: 'andy', score: 3.5 }),
        makeRating({
            user: 'jacob',
            score: 5.5,
            blurb: 'A vampire film that forgets it is one, and is better for it.',
            blurbAddedAt: '2026-10-14T04:00:00Z',
        }),
        makeRating({ user: 'gabe', score: 3 }),
    ],
    { year: '1994', actors: 'Maggie Cheung' }
);
const unanimous = film('tt2600007', 'All Fives', '11/02/2026', 'Gabe', four(5, 5, 5, 5), {
    year: '1963',
});
const upcoming = film('tt2600008', 'Up Next', null, 'Gabe', []);

const films2026 = [irma, narcissus, fisher, z, odyssey, nadja, unanimous];
const films = [midOf2025, lastOf2025, ...films2026, upcoming];

// --- Logs ---------------------------------------------------------------

const entry = (overrides: Partial<WatchedEntry>): WatchedEntry => ({
    imdbID: 'tt0000000',
    watchDate: '2026-01-01',
    score: null,
    scoreQualifier: null,
    blurb: null,
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
});

const summaries: Record<string, ListFilmSummary> = {
    tt9000000: { imdbID: 'tt9000000', title: 'Logged in 2025', year: '1980', poster: null },
    tt9000001: {
        imdbID: 'tt9000001',
        title: 'The Thing',
        year: '1982',
        poster: 'https://example.com/thing.jpg',
        runtime: '109 min',
        genre: 'Horror, Sci-Fi',
        director: 'John Carpenter',
    },
    tt9000002: {
        imdbID: 'tt9000002',
        title: 'Halloween',
        year: '1978',
        poster: null,
        runtime: '91 min',
        genre: 'Horror',
        director: 'John Carpenter',
    },
    tt9000004: {
        imdbID: 'tt9000004',
        title: 'Shared Film',
        year: '2001',
        poster: null,
        runtime: '100 min',
        genre: 'Drama',
        director: 'Someone Else',
    },
};

const jacobLog: WatchedEntry[] = [
    entry({ imdbID: 'tt9000004', watchDate: '2026-03-02', score: 7 }),
    // A club film, logged again on his own: still a log entry.
    entry({ imdbID: fisher.imdbID, watchDate: '2026-01-15' }),
    entry({ imdbID: 'tt9000002', watchDate: '2026-01-08', score: 6 }),
    entry({ imdbID: 'tt9000001', watchDate: '2026-01-01', score: 8, blurb: 'one two three' }),
    entry({ imdbID: 'tt9000000', watchDate: '2025-12-31', score: 9, blurb: 'Last year.' }),
];
const gabeLog: WatchedEntry[] = [
    entry({ imdbID: 'tt9000004', watchDate: '2026-05-05', score: 4, blurb: 'a b c d e f' }),
];

// --- Trophies, lists, responses ------------------------------------------

const trophies = {
    // A site award in 2026 for a 2025 film: counts by when it was handed out.
    [midOf2025.imdbID]: [
        makeTrophy({
            recipient: 'Gabe',
            award: 'Bad Boy Trophy',
            awardedBy: 'Jacob',
            awardedAt: '2026-03-01T18:00:00Z',
        }),
    ],
    // 9pm New Year's Eve in Chicago: 2025's, not 2026's.
    [irma.imdbID]: [
        makeTrophy({
            recipient: 'Andy',
            award: 'Special Connection Award',
            awardedBy: 'Jacob',
            awardedAt: '2026-01-01T03:00:00Z',
        }),
    ],
    [fisher.imdbID]: [
        makeTrophy({
            recipient: 'Joey',
            award: 'Togetherness Award',
            awardedBy: 'Andy',
            awardedAt: '2026-03-25T02:00:00Z',
        }),
    ],
};

const list = (id: string, owner: string, createdAt: string): FilmListDefinition => ({
    id,
    name: `List ${id}`,
    owner,
    description: null,
    createdAt,
    entries: [],
});
const lists = [
    list('jacob-2026', 'Jacob', '2026-04-01T12:00:00Z'),
    list('jacob-2025', 'Jacob', '2025-04-01T12:00:00Z'),
    // New Year's Eve in Chicago.
    list('gabe-nye', 'Gabe', '2027-01-01T03:00:00Z'),
];

const responses = {
    threads: {
        [logThreadId('Jacob', 'tt9000001')]: {
            reactions: { love: ['Gabe', 'Andy', 'Joey'] },
            comments: [],
        },
        [reviewThreadId('Jacob', nadja.imdbID)]: { reactions: { like: ['Gabe'] }, comments: [] },
        [clubThreadId(fisher.imdbID)]: {
            reactions: { fire: ['Andy', 'Gabe', 'Joey', 'Jacob'] },
            comments: [],
        },
        [listThreadId('jacob-2026')]: { reactions: { clap: ['Joey'] }, comments: [] },
        // On a 2025 log entry: not this year's.
        [logThreadId('Jacob', 'tt9000000')]: {
            reactions: { love: ['Gabe', 'Andy', 'Joey', 'Mark', 'Greg'] },
            comments: [],
        },
    },
};

const members = [
    makeMember({ name: 'Andy', queue: 3 }),
    makeMember({ name: 'Gabe', queue: 4 }),
    makeMember({ name: 'Jacob', queue: 2 }),
    makeMember({ name: 'Joey', queue: 1 }),
    makeMember({ name: 'Mark' }),
    makeMember({ name: 'Greg' }),
];

const sources: RetrospectiveSources = {
    films,
    watched: { Jacob: jacobLog, Gabe: gabeLog, Andy: [] },
    summaries,
    trophies,
    responses,
    lists,
    members,
};

const club2026 = () => buildClubRetrospective(2026, sources, NOW);
const jacob2026 = () => buildMemberRetrospective(2026, 'jacob', sources, NOW)!;

// ---------------------------------------------------------------------------

describe('yearsWithData', () => {
    it('lists every year with a screening or a log entry', () => {
        expect(yearsWithData(sources)).toEqual([2025, 2026]);
    });
});

describe('memberYears', () => {
    it('lists exactly the years a member has a report of their own', () => {
        ['Andy', 'Gabe', 'Jacob', 'Joey'].forEach((name) => {
            const expected = [2024, 2025, 2026, 2027].filter(
                (year) => buildMemberRetrospective(year, name, sources, NOW) !== null
            );
            expect(memberYears(name.toLowerCase(), sources)).toEqual(expected);
        });
        expect(memberYears('Jacob', sources)).toEqual([2025, 2026]);
    });

    it('has none for a guest, a past member, or a stranger', () => {
        expect(memberYears('Greg', sources)).toEqual([]);
        expect(memberYears('Mark', sources)).toEqual([]);
        expect(memberYears('Nobody', sources)).toEqual([]);
    });
});

describe('buildClubRetrospective', () => {
    it('counts the year by watch date, flags pods, and compares with the year before', () => {
        const report = club2026();
        expect(report.films.map((f) => f.title)).toEqual(films2026.map((f) => f.title));
        expect(report.count).toEqual({
            films: 7,
            minutes: 697,
            previousYear: 2,
            mostSince: null,
            averages: [
                { year: 2025, average: expect.closeTo(5.375) },
                { year: 2026, average: expect.closeTo(34.75 / 6) },
            ],
        });
    });

    it("averages each year's films by the members with the club then, leaving out popcorn pods", () => {
        // Greg's 9 is a guest's, and the popcorn pod's 9s aren't counted at all.
        const withGuest = film('tt2600009', 'Guest Night', '11/05/2026', 'Joey', [
            ...four(6, 6, 6, 6),
            makeRating({ user: 'greg', score: 9 }),
        ]);
        const pod = film('tt2600010', 'Another Pod', '11/06/2026', '', four(9, 9, 9, 9), {
            popcornPod: true,
        });
        const { averages } = buildClubRetrospective(
            2026,
            { ...sources, films: [...films, withGuest, pod] },
            NOW
        ).count!;
        expect(averages[1]).toEqual({ year: 2026, average: expect.closeTo(40.75 / 7) });
    });

    it('names the last year with as many films, or calls it the most yet', () => {
        const yearOf = (y: number, n: number) =>
            Array.from({ length: n }, (_, i) =>
                film(`tt${y}${String(i).padStart(3, '0')}`, `${y} #${i}`, `03/01/${y}`, 'Andy', [])
            );
        const withHistory = (...earlier: [number, number][]) =>
            buildClubRetrospective(
                2026,
                {
                    ...sources,
                    films: [...earlier.flatMap(([y, n]) => yearOf(y, n)), ...films2026],
                },
                NOW
            ).count!.mostSince;
        // 2026 has 7.
        expect(withHistory([2021, 9], [2022, 7], [2023, 5], [2024, 3], [2025, 2])).toBe(2022);
        expect(withHistory([2023, 5], [2024, 3], [2025, 2])).toBe('ever');
        // Two years back is only "up from last year".
        expect(withHistory([2024, 8], [2025, 2])).toBeNull();
        expect(withHistory([2025, 2])).toBeNull();
    });

    it('puts a film watched 12/31/25 in 2025, not 2026', () => {
        expect(club2026().films.map((f) => f.imdbID)).not.toContain(lastOf2025.imdbID);
        expect(buildClubRetrospective(2025, sources, NOW).films.map((f) => f.imdbID)).toEqual([
            midOf2025.imdbID,
            lastOf2025.imdbID,
        ]);
    });

    it('says whether the year is still running', () => {
        expect(club2026().inProgress).toBe(true);
        expect(buildClubRetrospective(2025, sources, NOW).inProgress).toBe(false);
    });

    it('finds the busiest month and the longest gap between screenings', () => {
        const { calendar } = club2026();
        expect(calendar!.busiestMonth).toEqual({ months: [0], count: 2 });
        expect(calendar!.longestGap).toMatchObject({ days: 79 });
        expect(calendar!.longestGap!.from.imdbID).toBe(fisher.imdbID);
        expect(calendar!.longestGap!.to.imdbID).toBe(z.imdbID);
        expect(calendar!.first.imdbID).toBe(irma.imdbID);
        expect(calendar!.last.imdbID).toBe(unanimous.imdbID);
    });

    it('reads countries, languages and decades the way the almanac does', () => {
        const { places } = club2026();
        expect(places!.countries[0]).toMatchObject({ name: 'USA', y: 4 });
        expect(places!.countries.find((c) => c.name === 'France')).toMatchObject({ y: 2 });
        expect(places!.languages.find((l) => l.name === 'French')).toMatchObject({ y: 1 });
        expect(places!.decades[0].name).toBe('1940s');
        expect(places!.oldest.imdbID).toBe(narcissus.imdbID);
        expect(places!.newest.imdbID).toBe(odyssey.imdbID);
    });

    it('averages the release years and sets countries and the average against the year before', () => {
        const { places } = club2026();
        // 1996, 1947, 1991, 1969, 2026, 1994, 1963 → 1983.7
        expect(places!.averageYear).toBe(1984);
        // Both 2025 films take the factory's USA and 2020.
        expect(places!.previousYear).toEqual({ countries: 1, averageYear: 2020 });
        expect(buildClubRetrospective(2025, sources, NOW).places!.previousYear).toBeNull();
    });

    it('sets out what each member loved and least loved, without ranking anyone', () => {
        const { favourites } = club2026();
        expect(
            favourites!.map((f) => [
                f.member.name,
                f.loved.film.imdbID,
                f.loved.score,
                f.leastLoved?.film.imdbID,
                f.leastLoved?.score,
            ])
        ).toEqual([
            // Andy's 7s are a three-way tie; the earliest screening wins it.
            ['Andy', irma.imdbID, 7, nadja.imdbID, 3.5],
            ['Gabe', fisher.imdbID, 8, nadja.imdbID, 3],
            // Jacob's 3 is for the popcorn pod, which doesn't count toward either.
            ['Jacob', z.imdbID, 8, narcissus.imdbID, 4.5],
            ['Joey', irma.imdbID, 7, nadja.imdbID, 2],
        ]);
    });

    it("never makes a popcorn pod anyone's favourite", () => {
        const pod = film('tt2600010', 'Another Pod', '11/06/2026', '', four(9, 9, 9, 9), {
            popcornPod: true,
        });
        const { favourites } = buildClubRetrospective(
            2026,
            { ...sources, films: [...films, pod] },
            NOW
        );
        expect(favourites!.map((f) => f.loved.film.imdbID)).not.toContain(pod.imdbID);
        const jacob = buildMemberRetrospective(
            2026,
            'jacob',
            { ...sources, films: [...films, pod] },
            NOW
        )!;
        expect(jacob.scores!.highest.film.imdbID).toBe(z.imdbID);
        expect(jacob.closing.favourite!.film.imdbID).toBe(z.imdbID);
    });

    it('finds what the members loved most and least together, guests aside', () => {
        const { together } = club2026();
        // The Fisher King: (7 + 8 + 7.5 + 7) / 4. Nadja: (2 + 3.5 + 5.5 + 3) / 4.
        expect(together!.loved.film.imdbID).toBe(fisher.imdbID);
        expect(together!.loved.average).toBeCloseTo(7.375);
        expect(together!.leastLoved!.film.imdbID).toBe(nadja.imdbID);
        expect(together!.leastLoved!.average).toBeCloseTo(3.5);
    });

    it('lists who picked what, in screening order, leaving pods out', () => {
        const { selections } = club2026();
        expect(selections!.map((p) => [p.selector, p.films.map((f) => f.imdbID)])).toEqual([
            ['Jacob', [irma.imdbID, nadja.imdbID]],
            ['Andy', [narcissus.imdbID, z.imdbID]],
            ['Joey', [fisher.imdbID]],
            ['Gabe', [unanimous.imdbID]],
        ]);
    });

    it('counts trophies by when they were given, sheet awards by their screening', () => {
        const { trophies: t } = club2026();
        expect(t!.total).toBe(3);
        expect(awardKey(t!.mostGiven.award)).toBe('togetherness');
        expect(t!.mostGiven.count).toBe(2);
        expect(t!.topRecipient).toEqual({ recipient: 'Joey', count: 2 });
        // The New Year's Eve award went to 2025.
        expect(t!.trophies.map((x) => x.recipient)).not.toContain('Andy');
        expect(buildClubRetrospective(2025, sources, NOW).trophies!.trophies[0].recipient).toBe(
            'Andy'
        );
    });

    it('counts log entries off the docket, and the film two members logged', () => {
        const { offDocket } = club2026();
        expect(offDocket!.entries).toBe(5);
        expect(offDocket!.byMember).toEqual([
            { name: 'Jacob', count: 4 },
            { name: 'Gabe', count: 1 },
        ]);
        expect(offDocket!.sharedFilms).toEqual([
            {
                imdbID: 'tt9000004',
                title: 'Shared Film',
                poster: null,
                members: ['Gabe', 'Jacob'],
            },
        ]);
    });

    it('leaves off the docket out until a year has more than three entries', () => {
        // 2025 holds a single entry, so the log's first off-docket year is 2026.
        expect(buildClubRetrospective(2025, sources, NOW).offDocket).toBeNull();
        // Once a year has cleared the bar, later years show whatever they have.
        const later = buildClubRetrospective(
            2027,
            {
                ...sources,
                watched: {
                    ...sources.watched,
                    Gabe: [...gabeLog, entry({ imdbID: 'tt9000009', watchDate: '2027-02-02' })],
                },
            },
            NOW
        );
        expect(later.offDocket!.entries).toBe(1);
    });

    it('counts a member a review says they watched it with as having logged it too', () => {
        const withCompany = (blurb: string) => ({
            ...sources,
            watched: {
                ...sources.watched,
                Jacob: jacobLog.map((e) => (e.imdbID === 'tt9000004' ? { ...e, blurb } : e)),
            },
        });
        const { offDocket } = buildClubRetrospective(
            2026,
            withCompany('Saw it at the Heights with Jenny, Greg, and Joey. Lovely time.'),
            NOW
        );
        // Joey and Greg, the intern; Jenny isn't in the club.
        expect(offDocket!.entries).toBe(7);
        expect(offDocket!.byMember).toEqual([
            { name: 'Jacob', count: 4 },
            { name: 'Gabe', count: 1 },
            { name: 'Greg', count: 1 },
            { name: 'Joey', count: 1 },
        ]);
        expect(offDocket!.sharedFilms.map((f) => f.members)).toEqual([
            ['Gabe', 'Greg', 'Jacob', 'Joey'],
        ]);

        // A name outside the "with" clause is not company.
        const named = buildClubRetrospective(
            2026,
            withCompany('Joey would hate this. I watched it with my sister.'),
            NOW
        ).offDocket!;
        expect(named.entries).toBe(5);
        expect(named.sharedFilms.map((f) => f.members)).toEqual([['Gabe', 'Jacob']]);
    });

    it('lists every film more than one member saw, most members first, then earliest', () => {
        const blurbs: Record<string, string> = {
            tt9000001: 'With Joey.',
            tt9000002: 'Saw it with Joey and Andy.',
            [fisher.imdbID]: 'With Andy.',
        };
        const { offDocket } = buildClubRetrospective(
            2026,
            {
                ...sources,
                watched: {
                    ...sources.watched,
                    Jacob: jacobLog.map((e) =>
                        blurbs[e.imdbID] ? { ...e, blurb: blurbs[e.imdbID] } : e
                    ),
                },
            },
            NOW
        );
        expect(offDocket!.sharedFilms.map((f) => [f.title, f.members])).toEqual([
            ['Halloween', ['Andy', 'Jacob', 'Joey']],
            // Two each: the one two members logged themselves leads, then by date.
            ['Shared Film', ['Gabe', 'Jacob']],
            ['The Thing', ['Jacob', 'Joey']],
            ['The Fisher King', ['Andy', 'Jacob']],
        ]);
    });

    it('collects the year’s reviews, club and personal, dated by when they were written', () => {
        const { words } = club2026();
        // Nadja's and The Odyssey's, the late one on a 2025 film, and two log reviews.
        expect(words!.count).toBe(5);
        expect(words!.club).toBe(3);
        expect(words!.log).toBe(2);
        expect(words!.longest).toMatchObject({ imdbID: nadja.imdbID, member: 'Jacob' });
        expect(words!.mostReacted).toMatchObject({
            source: 'log',
            imdbID: 'tt9000001',
            reactions: 3,
        });
        // Fullest first, one from each member before a second from anyone,
        // except that Jacob never opens. Too few run past a sentence, so
        // short ones are kept.
        expect(words!.highlights.map((r) => [r.member, r.imdbID])).toEqual([
            ['Gabe', 'tt9000004'],
            ['Jacob', nadja.imdbID],
            ['Jacob', 'tt9000001'],
            ['Gabe', lastOf2025.imdbID],
        ]);
    });

    it('leaves the words out of a year with one writer, unless a voice from the future joins them', () => {
        const joined = CLUB_YEARS.gabe.joined!;
        const before = joined - 1;
        const rated = (user: string, blurb: string, blurbAddedAt?: string) =>
            makeRating({ user, score: 7, blurb, blurbAddedAt });
        const one = film('tt2000010', 'One', `03/01/${before}`, 'Jacob', [
            rated('jacob', 'Written on the night, from the sheet.'),
        ]);
        const words = (f: Film[]) =>
            buildClubRetrospective(before, { ...sources, films: [...films, ...f] }, NOW).words;

        // Jacob alone: no slide.
        expect(words([one])).toBeNull();

        // Gabe, who joined later, wrote on the same film years on.
        const later = `${joined + 3}-10-31T02:50:46Z`;
        const withGabe = film('tt2000010', 'One', `03/01/${before}`, 'Jacob', [
            rated('jacob', 'Written on the night, from the sheet.'),
            rated('gabe', 'Caught up with this one long after, and glad I did.', later),
        ]);
        const w = words([withGabe])!;
        expect(w.count).toBe(1);
        // Both quoted, on the one film. Jacob never opens the slide, so the
        // future goes first when he's the only other voice.
        expect(w.highlights.map((r) => [r.member, r.writtenAt ?? null])).toEqual([
            ['Gabe', later],
            ['Jacob', null],
        ]);
        expect(w.future.map((r) => [r.member, r.imdbID, r.writtenAt])).toEqual([
            ['Gabe', 'tt2000010', later],
        ]);

        // A late review from a member who was already in the club doesn't count.
        const lateMember = film('tt2000010', 'One', `03/01/${before}`, 'Jacob', [
            rated('jacob', 'Written on the night, from the sheet.'),
            rated('andy', 'Came back to this one much later.', later),
        ]);
        expect(words([lateMember])).toBeNull();
    });

    it('hears from everyone before anyone twice, one-liners and the future included', () => {
        const joined = CLUB_YEARS.gabe.joined!;
        const before = joined - 1;
        const later = `${joined + 3}-10-27T12:00:00Z`;
        const long = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
        const rated = (user: string, blurb: string, blurbAddedAt?: string) =>
            makeRating({ user, score: 7, blurb, blurbAddedAt });
        const year = [
            film('tt2000020', 'A', `02/01/${before}`, 'Jacob', [
                rated('jacob', long(50)),
                rated('gabe', long(40), later),
            ]),
            film('tt2000021', 'B', `03/01/${before}`, 'Jacob', [rated('jacob', long(80))]),
            film('tt2000022', 'C', `04/01/${before}`, 'Jacob', [rated('jacob', long(30))]),
            film('tt2000023', 'D', `05/01/${before}`, 'Jacob', [rated('jacob', long(20))]),
            film('tt2000024', 'E', `06/01/${before}`, 'Andy', [rated('andy', 'Short and sweet.')]),
            film('tt2000025', 'F', `07/01/${before}`, 'Andy', [rated('andy', 'Also short.')]),
        ];
        const { words } = buildClubRetrospective(
            before,
            { ...sources, films: [...films, ...year] },
            NOW
        );
        // Andy opens: Jacob never does.
        expect(words!.highlights.map((r) => [r.member, r.title])).toEqual([
            ['Andy', 'E'],
            ['Jacob', 'B'],
            ['Jacob', 'C'],
            // Gabe's, on a film nobody else is quoted on, last.
            ['Gabe', 'A'],
        ]);
    });

    it('dates reactions by what they were left on', () => {
        const { reactions } = club2026();
        expect(reactions!.total).toBe(3 + 1 + 4 + 1);
        expect(reactions!.topReaction).toEqual({ key: 'fire', count: 4 });
        expect(reactions!.topThread.count).toBe(4);
        expect(reactions!.topThread.subject).toMatchObject({
            kind: 'club',
            imdbID: fisher.imdbID,
        });
    });

    it('names the repeat artists, with their role and part on each film', () => {
        const { faces } = club2026();
        expect(faces).toHaveLength(1);
        expect(faces![0].name).toBe('Maggie Cheung');
        expect(faces![0].credits.map((c) => [c.film.imdbID, c.roles, c.character])).toEqual([
            // Irma Vep's cast names her part; Nadja's has no cast list.
            [irma.imdbID, ['Actor'], 'Maggie'],
            [nadja.imdbID, ['Actor'], undefined],
        ]);
    });

    it('lists who played themselves, voices included, film by film', () => {
        const { themselves } = club2026();
        expect(themselves!.map((t) => [t.film.imdbID, t.names])).toEqual([
            [z.imdbID, ['Jane Birkin', 'Jim Lovell', 'Charlotte Gainsbourg']],
        ]);
    });

    it('adds those the cast credits under a part’s name', () => {
        const extra = { [irma.imdbID]: ['Maggie Cheung'], [z.imdbID]: ['Jane Birkin'] };
        expect(playingThemselves([irma, z], extra)!.map((t) => [t.film.title, t.names])).toEqual([
            ['Irma Vep', ['Maggie Cheung']],
            ['Z', ['Jane Birkin', 'Jim Lovell', 'Charlotte Gainsbourg']],
        ]);
        expect(playingThemselves([fisher], {})).toBeNull();
    });

    it('finds people the club had met on earlier years’ films', () => {
        const { returning } = club2026();
        expect(
            returning!.map((r) => [
                r.name,
                r.now.map((c) => [c.film.imdbID, c.roles]),
                r.before.map((c) => [c.film.imdbID, c.roles, c.year]),
            ])
        ).toEqual([
            // A director outweighs an actor at the same count.
            [
                'Olivier Assayas',
                [[irma.imdbID, ['Director']]],
                [[midOf2025.imdbID, ['Director'], 2025]],
            ],
            [
                'Jean-Pierre Léaud',
                [[irma.imdbID, ['Actor']]],
                [[midOf2025.imdbID, ['Actor'], 2025]],
            ],
        ]);
    });

    it('lists active members with a report on the closing slide', () => {
        expect(club2026().roster.map((m) => m.name)).toEqual(['Andy', 'Gabe', 'Jacob', 'Joey']);
    });

    it('leaves a member out of the years before they joined', () => {
        const joined = CLUB_YEARS.gabe.joined!;
        const before = film('tt2000002', 'Before', `05/01/${joined - 1}`, 'Andy', four(6, 9, 5, 4));
        const withBefore = { ...sources, films: [...films, before] };
        const report = buildClubRetrospective(joined - 1, withBefore, NOW);
        expect(report.roster.map((m) => m.name)).not.toContain('Gabe');
        expect(report.reports.map((m) => m.name)).not.toContain('Gabe');
        expect(report.guests).toEqual([]);
        expect(report.favourites!.map((f) => f.member.name)).not.toContain('Gabe');
        // (6 + 5 + 4) / 3: Gabe's catch-up 9 aside.
        expect(report.together!.loved.average).toBeCloseTo(5);
        expect(buildMemberRetrospective(joined - 1, 'Gabe', withBefore, NOW)).toBeNull();
        expect(memberYears('Gabe', withBefore)).not.toContain(joined - 1);
    });

    it('keeps a past member on the roster for their years, with no report', () => {
        const left = CLUB_YEARS.mark.left!;
        const picked = (y: number, id: string) =>
            film(id, id, `05/01/${y}`, 'Mark', four(5, 5, 5, 5));
        const withMark = {
            ...sources,
            films: [...films, picked(left, 'tt2000003'), picked(left + 1, 'tt2000004')],
        };
        const during = buildClubRetrospective(left, withMark, NOW);
        expect(during.roster.map((m) => m.name)).toContain('Mark');
        expect(during.reports.map((m) => m.name)).not.toContain('Mark');
        expect(
            buildClubRetrospective(left + 1, withMark, NOW).roster.map((m) => m.name)
        ).not.toContain('Mark');
    });

    it('mentions the intern in passing, and nobody else off the roster', () => {
        expect(club2026().guests.map((g) => [g.member.name, g.films.map((f) => f.imdbID)])).toEqual(
            [['Greg', [odyssey.imdbID]]]
        );
    });

    it('welcomes each newcomer in the year they arrived', () => {
        const welcomed = (y: number) =>
            buildClubRetrospective(y, sources, NOW).welcomes?.map((w) => [
                w.member.name,
                w.line,
                w.first?.imdbID ?? null,
            ]) ?? null;
        expect(welcomed(2025)).toEqual([['Greg', WELCOMES.greg.line, null]]);
        expect(welcomed(CLUB_YEARS.gabe.joined!)).toEqual([['Gabe', WELCOMES.gabe.line, null]]);
        expect(welcomed(2026)).toBeNull();
    });

    it('gathers the popcorn pods, and the ones still to come only in the current year', () => {
        const pending = film('tt2600011', 'Still Showing', null, '', [], { popcornPod: true });
        const withPending = { ...sources, films: [...films, pending] };
        const pods = buildClubRetrospective(2026, withPending, NOW).popcornPods!;
        expect(pods.watched.map((f) => f.imdbID)).toEqual([odyssey.imdbID]);
        expect(pods.upcoming.map((f) => f.imdbID)).toEqual([pending.imdbID]);
        expect(pods.firstYear).toBe(true);
        // A past year doesn't claim an undated pod.
        expect(buildClubRetrospective(2025, withPending, NOW).popcornPods).toBeNull();
        // A later year's pod is no longer the first.
        const later = film('tt2600012', 'Sequel', '3/1/27', '', [], { popcornPod: true });
        const next = buildClubRetrospective(2027, { ...sources, films: [...films, later] }, NOW);
        expect(next.popcornPods).toMatchObject({ firstYear: false, upcoming: [] });
    });

    it('leaves every slide null for a year with nothing in it', () => {
        const report = buildClubRetrospective(2024, sources, NOW);
        const { year, inProgress, films: f, roster, reports, guests, ...slides } = report;
        expect(year).toBe(2024);
        expect(inProgress).toBe(false);
        expect(f).toEqual([]);
        expect(roster).toEqual([]);
        expect(reports).toEqual([]);
        expect(guests).toEqual([]);
        Object.values(slides).forEach((slide) => expect(slide).toBeNull());
    });

    it('never lets a log entry change a club figure', () => {
        const withLogs = club2026();
        const withoutLogs = buildClubRetrospective(2026, { ...sources, watched: {} }, NOW);
        const clubFields = [
            'films',
            'count',
            'calendar',
            'places',
            'favourites',
            'together',
            'returning',
            'selections',
            'trophies',
            'faces',
            'standout',
        ] as const;
        clubFields.forEach((field) => expect(withLogs[field]).toEqual(withoutLogs[field]));
    });
});

describe('the year’s standout', () => {
    /**
     * `n` films screened in `year`, every member giving each `score`; the rest
     * of each film (runtime, country, language, release year) from `overrides`.
     */
    const yearOf = (year: number, n: number, score: number, overrides: Partial<Film> = {}) =>
        Array.from({ length: n }, (_, i) =>
            film(
                `tt${year}${String(i).padStart(3, '0')}`,
                `${year} film ${i + 1}`,
                `${(i % 12) + 1}/1/${year}`,
                'Andy',
                four(score, score, score, score),
                {
                    runtime: '100 min',
                    country: 'United States',
                    language: 'English',
                    year: '1980',
                    ...overrides,
                }
            )
        );
    const standoutOf = (year: number, ...years: Film[][]) =>
        buildClubRetrospective(year, { ...sources, films: years.flat(), watched: {} }, NOW)
            .standout;

    it('puts a highest score first, against later years too', () => {
        const years = [yearOf(2023, 3, 6), yearOf(2024, 3, 7), yearOf(2025, 5, 5)];
        expect(standoutOf(2024, ...years)).toMatchObject({
            kind: 'highest-score',
            years: [
                { year: 2023, value: 6 },
                { year: 2024, value: 7 },
                { year: 2025, value: 5 },
            ],
            next: { value: 6, years: [2023] },
            share: null,
        });
    });

    it('lets a lowest score stand out only when nothing else does', () => {
        // 2025 scores lowest, but it also has the most films, which wins.
        const busier = [yearOf(2023, 3, 6), yearOf(2024, 3, 7), yearOf(2025, 5, 5)];
        expect(standoutOf(2025, ...busier)?.kind).toBe('most-films');
        // The same year with nothing else to its name.
        const level = [yearOf(2023, 3, 6), yearOf(2024, 3, 7), yearOf(2025, 3, 5)];
        expect(standoutOf(2025, ...level)).toMatchObject({
            kind: 'lowest-score',
            next: { value: 6, years: [2023] },
        });
    });

    it('falls to how much we watched when the score is no record', () => {
        // 2025 has the most films, and its middling score holds nothing.
        const years = [yearOf(2023, 3, 6), yearOf(2024, 3, 7), yearOf(2025, 5, 6.5)];
        expect(standoutOf(2025, ...years)).toMatchObject({
            kind: 'most-films',
            next: { value: 3, years: [2023, 2024] },
        });
    });

    it('counts a tie at the printed precision as no record', () => {
        // 6.04 prints as 6.0, level with 2023, so the score says nothing.
        const years = [
            yearOf(2023, 3, 6),
            yearOf(2024, 3, 6.04),
            yearOf(2025, 3, 7, { country: 'France' }),
        ];
        expect(standoutOf(2024, ...years)).toBeNull();
    });

    it('reaches past volume and places to a share of the films', () => {
        // Level on score, films, hours and countries. 2025 has the most
        // languages; 2024, all in Japanese, the most not in English.
        const englishAnd = (language: string) => [
            ...yearOf(2025, 2, 6, { language }),
            film('tt2025009', 'In English', '12/1/2025', 'Andy', four(6, 6, 6, 6), {
                runtime: '100 min',
                country: 'United States',
                language: 'English',
                year: '1980',
            }),
        ];
        const years = [
            yearOf(2023, 3, 6),
            yearOf(2024, 3, 6, { language: 'Japanese' }),
            englishAnd('French'),
        ];
        expect(standoutOf(2025, ...years)?.kind).toBe('most-languages');
        expect(standoutOf(2024, ...years)).toMatchObject({
            kind: 'least-english',
            share: { count: 3, of: 3 },
            next: { value: 67, years: [2025] },
        });
    });

    it('leaves an average or a share out of a year of only a film or two', () => {
        // 2026's one film would make it the best-scored year by far, but one
        // film is no year: 2025 holds the record.
        const years = [
            yearOf(2023, 3, 6),
            yearOf(2024, 3, 5),
            yearOf(2025, 3, 7),
            yearOf(2026, 1, 9),
        ];
        expect(standoutOf(2026, ...years)).toBeNull();
        expect(standoutOf(2025, ...years)).toMatchObject({
            kind: 'highest-score',
            years: [
                { year: 2023, value: 6 },
                { year: 2024, value: 5 },
                { year: 2025, value: 7 },
            ],
        });
    });

    it('needs three years to stand out among', () => {
        expect(standoutOf(2024, yearOf(2023, 3, 6), yearOf(2024, 3, 7))).toBeNull();
    });
});

describe('a member’s standout', () => {
    /**
     * Three films screened in `year`, each scored as `scores` gives (andy,
     * gabe, jacob, joey); everything else about them the same every year.
     */
    const yearOf = (year: number, scores: ClubRating[]) =>
        [1, 2, 3].map((i) =>
            film(`tt${year}00${i}`, `${year} film ${i}`, `${i}/1/${year}`, 'Andy', scores, {
                runtime: '100 min',
                country: 'United States',
                language: 'English',
                year: '1980',
            })
        );
    const standoutOf = (member: string, year: number, ...years: Film[][]) =>
        buildMemberRetrospective(
            year,
            member,
            { ...sources, films: years.flat(), watched: {} },
            NOW
        )?.standout;

    it('sets their score against their own other years, not anyone else’s', () => {
        // Everyone else is level; Jacob scored 2024 highest of his years.
        const years = [
            yearOf(2023, four(9, 9, 6, 9)),
            yearOf(2024, four(5, 5, 8, 5)),
            yearOf(2025, four(7, 7, 7, 7)),
        ];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'highest-score',
            years: [
                { year: 2023, value: 6 },
                { year: 2024, value: 8 },
                { year: 2025, value: 7 },
            ],
            next: { value: 7, years: [2025] },
        });
        expect(standoutOf('Jacob', 2023, ...years)?.kind).toBe('lowest-score');
    });

    it('keeps every year’s films, with their score and the rest of the room’s', () => {
        const years = [
            yearOf(2023, four(9, 9, 6, 9)),
            yearOf(2024, four(5, 5, 8, 5)),
            yearOf(2025, four(7, 7, 7, 7)),
        ];
        // A guest's 0 on one 2023 film moves nothing.
        years[0][0].movieClubInfo!.clubRatings.push(makeRating({ user: 'greg', score: 0 }));
        const { years: figures } = standoutOf('Jacob', 2024, ...years)!;
        expect(figures.map((y) => y.films.length)).toEqual([3, 3, 3]);
        expect(figures[0].films[0]).toMatchObject({
            film: { imdbID: years[0][0].imdbID },
            score: 6,
            room: 9,
        });
        // A least's films come lowest first, as this year's own do.
        const lowest = standoutOf('Jacob', 2023, ...years)!;
        expect(lowest.years[1].films.map((f) => f.score)).toEqual([8, 8, 8]);
    });

    it('leaves out the years before they joined', () => {
        // Gabe joined in 2023; his 9 on a 2020 film was a catch-up.
        expect(CLUB_YEARS.gabe.joined).toBe(2023);
        const years = [
            yearOf(2020, four(6, 9, 6, 6)),
            yearOf(2023, four(6, 6, 6, 6)),
            yearOf(2024, four(6, 8, 6, 6)),
            yearOf(2025, four(6, 7, 6, 6)),
        ];
        expect(standoutOf('Gabe', 2024, ...years)).toMatchObject({
            kind: 'highest-score',
            years: [
                { year: 2023, value: 6 },
                { year: 2024, value: 8 },
                { year: 2025, value: 7 },
            ],
        });
    });

    it('measures how far they sat from the room when their scores hold level', () => {
        // Jacob gives 6 every year; the room moves away from him and back.
        const years = [
            yearOf(2023, four(6, 6, 6, 6)),
            yearOf(2024, four(3, 3, 6, 3)),
            yearOf(2025, four(5, 5, 6, 5)),
        ];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'divided',
            next: { value: 1, years: [2025] },
        });
        expect(standoutOf('Jacob', 2023, ...years)?.kind).toBe('agreed');
    });

    it('takes what the films were from their own picks, not the club’s year', () => {
        // Everyone gives everything a 6, so only the films can differ. In
        // 2024 Jacob picked three Japanese films; in 2025 Andy picked three
        // French ones, which say nothing about Jacob's picks.
        const picks = (year: number, selector: string, language: string, from: number) =>
            [0, 1, 2].map((i) =>
                film(
                    `tt${year}${selector}${i}`,
                    `${selector}'s ${year} pick ${i + 1}`,
                    `${from + i}/1/${year}`,
                    selector,
                    four(6, 6, 6, 6),
                    { runtime: '100 min', country: 'United States', language, year: '1980' }
                )
            );
        const years = [
            picks(2023, 'Jacob', 'English', 1),
            picks(2024, 'Jacob', 'Japanese', 1),
            picks(2025, 'Jacob', 'English', 1),
            picks(2025, 'Andy', 'French', 6),
        ];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'least-english',
            share: { count: 3, of: 3 },
            next: { value: 0, years: [2023, 2025] },
        });
        // Andy's French picks are no record of Jacob's, and Andy's only year
        // of picks is 2025, with nothing of his to set it against: both fall
        // back to matching their best score on an American film.
        expect(standoutOf('Jacob', 2025, ...years)?.kind).toBe('country-favourite');
        expect(standoutOf('Andy', 2025, ...years)?.kind).toBe('country-favourite');
    });

    it('tells them the year their picks went over best, never worst', () => {
        // Jacob gives 6 to everything and picks three a year; the others give
        // his picks 5, then 8, then 6.
        const picksOf = (year: number, room: number) =>
            [1, 2, 3].map((i) =>
                film(
                    `tt${year}00${i}`,
                    `${year} pick ${i}`,
                    `${i}/1/${year}`,
                    'Jacob',
                    four(room, room, 6, room),
                    {
                        runtime: '100 min',
                        country: 'United States',
                        language: 'English',
                        year: '1980',
                    }
                )
            );
        const years = [picksOf(2023, 5), picksOf(2024, 8), picksOf(2025, 6)];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'picks-loved',
            years: [
                { year: 2023, value: 5.3 },
                { year: 2024, value: 7.5 },
                { year: 2025, value: 6 },
            ],
            next: { value: 6, years: [2025] },
        });
        // 2023's picks fared worst of his years, which is nothing to tell him:
        // he gets the fallback, a match of his best on an American film.
        expect(standoutOf('Jacob', 2023, ...years)?.kind).toBe('country-favourite');
    });

    it('averages a year of two picks, and owns up to leaving out a year of one', () => {
        // Jacob gives 6 to everything; the room gives his picks 5, 8, 6 and 9,
        // but 2026's 9 is a single pick.
        const picksOf = (year: number, room: number, n: number) =>
            Array.from({ length: n }, (_, i) =>
                film(
                    `tt${year}00${i}`,
                    `${year} pick ${i}`,
                    `${i + 1}/1/${year}`,
                    'Jacob',
                    four(room, room, 6, room),
                    {
                        country: 'United States',
                    }
                )
            );
        const years = [
            picksOf(2023, 5, 2),
            picksOf(2024, 8, 2),
            picksOf(2025, 6, 2),
            picksOf(2026, 9, 1),
        ];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'picks-loved',
            years: [
                { year: 2023, value: 5.3 },
                { year: 2024, value: 7.5 },
                { year: 2025, value: 6 },
            ],
            thin: [2026],
        });
    });

    it('falls back to their best score on a film from one country', () => {
        // Jacob picks nothing and averages 6 every year; his best French film
        // was 2024's, while his best American one was 2025's.
        const yearOf = (year: number, us: [number, number], french: number) => [
            ...us.map((score, i) =>
                film(
                    `tt${year}00${i}`,
                    `${year} US ${i}`,
                    `${i + 1}/1/${year}`,
                    'Andy',
                    four(6, 6, score, 6),
                    {
                        country: 'United States',
                    }
                )
            ),
            film(`tt${year}009`, `${year} French`, `9/1/${year}`, 'Andy', four(6, 6, french, 6), {
                country: 'France',
            }),
        ];
        const years = [yearOf(2023, [6, 6], 6), yearOf(2024, [5, 5], 8), yearOf(2025, [7, 4], 7)];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'country-favourite',
            subject: 'France',
            years: [
                { year: 2023, value: 6 },
                { year: 2024, value: 8 },
                { year: 2025, value: 7 },
            ],
            next: { value: 7, years: [2025] },
        });
        expect(standoutOf('Jacob', 2024, ...years)?.films[0].title).toBe('2024 French');
    });

    /** One film Jacob scored, of the kinds `overrides` gives; everyone else gives it a 6. */
    const one = (id: string, date: string, jacob: number, overrides: Partial<Film> = {}) =>
        film(id, `Film ${id}`, date, 'Andy', four(6, 6, jacob, 6), {
            country: 'United States',
            language: 'English',
            year: '1985',
            genre: 'Drama',
            ...overrides,
        });

    it('settles for matching their best when nothing else sets the year apart', () => {
        const years = [[one('tt1', '1/1/2023', 7)], [one('tt2', '1/1/2024', 7)]];
        expect(standoutOf('Jacob', 2024, ...years)).toMatchObject({
            kind: 'country-favourite',
            subject: 'United States',
            next: { value: 7, years: [2023] },
        });
    });

    it('tells a year with no best of any kind by a first, the best-scored one', () => {
        // 2025 is below his best on every kind he'd met before, but it brought
        // his first Japanese film, from the 1950s, a romance.
        const years = [
            [one('tt1', '1/1/2023', 6)],
            [one('tt2', '1/1/2024', 6)],
            [
                one('tt3', '1/1/2025', 5),
                one('tt4', '2/1/2025', 6, {
                    country: 'Japan',
                    language: 'Japanese',
                    year: '1953',
                    genre: 'Romance',
                }),
            ],
        ];
        expect(standoutOf('Jacob', 2025, ...years)).toMatchObject({
            kind: 'country-favourite',
            subject: 'Japan',
            years: [{ year: 2025, value: 6 }],
            next: null,
        });
    });

    it('has nothing to say in a year they scored no club film', () => {
        const years = [
            yearOf(2023, four(6, 6, 6, 6)),
            yearOf(2024, four(6, 6, 7, 6)),
            yearOf(2025, four(6, 6, 8, 6)),
        ];
        const report = buildMemberRetrospective(
            2026,
            'Jacob',
            {
                ...sources,
                films: years.flat(),
                watched: {
                    Jacob: [
                        {
                            imdbID: 'tt0000900',
                            watchDate: '2026-03-01',
                            score: 7,
                            scoreQualifier: null,
                            blurb: null,
                            updatedAt: '2026-03-01T00:00:00Z',
                        },
                    ],
                },
            },
            NOW
        );
        expect(report?.standout).toBeNull();
    });
});

describe('buildMemberRetrospective', () => {
    it('counts club films and log films as two figures', () => {
        expect(jacob2026().count).toMatchObject({
            withClub: 7,
            onOwn: 4,
            minutes: { withClub: 97 + 6 * 120, onOwn: 100 + 120 + 91 + 109 },
        });
    });

    it('sets their club films beside each earlier year they saw any, log aside', () => {
        const { history, withClub } = jacob2026().count;
        expect(history[history.length - 1]).toEqual({ year: 2026, withClub });
        expect(history.slice(0, -1).every((h) => h.withClub > 0)).toBe(true);
        expect(buildMemberRetrospective(2025, 'Jacob', sources, NOW)!.count.history).toEqual(
            history.slice(0, -1)
        );
    });

    it('skips a year they saw nothing with the club', () => {
        const gap = film('tt2300002', 'Gap', '05/01/2023', 'Andy', four(5, 5, 5, 5));
        const history = buildMemberRetrospective(
            2026,
            'jacob',
            { ...sources, films: [...films, gap] },
            NOW
        )!.count.history;
        expect(history.map((h) => h.year)).toEqual([2023, 2025, 2026]);
    });

    it('starts their years with the club at the year they joined', () => {
        const joined = CLUB_YEARS.gabe.joined!;
        const before = film('tt2000001', 'Before', `05/01/${joined - 1}`, 'Andy', [
            makeRating({ user: 'gabe', score: 6 }),
        ]);
        const history = buildMemberRetrospective(
            2026,
            'gabe',
            { ...sources, films: [...films, before] },
            NOW
        )!.count.history;
        expect(history.map((h) => h.year)).not.toContain(joined - 1);
    });

    it('leaves scores added well after the screening out of their years with the club', () => {
        const withJacob = (watchDate: string, scoreAddedAt: string, imdbID: string) =>
            film(imdbID, imdbID, watchDate, 'Andy', [
                makeRating({ user: 'jacob', score: 6, scoreAddedAt }),
            ]);
        const history = (extra: Film[]) =>
            buildMemberRetrospective(
                2026,
                'jacob',
                { ...sources, films: [...films, ...extra] },
                NOW
            )!.count.history;
        const base = history([]);

        // Caught up on years later: no 2023 bar, and 2025 unchanged.
        expect(
            history([
                withJacob('03/01/2023', '2026-10-31T12:00:00Z', 'tt2300001'),
                withJacob('06/02/2025', '2026-10-31T12:00:00Z', 'tt2500003'),
            ])
        ).toEqual(base);
        // Scored on the site the next morning: still a night with the club.
        const nextDay = history([withJacob('06/02/2025', '2025-06-03T12:00:00Z', 'tt2500003')]);
        expect(nextDay.find((h) => h.year === 2025)!.withClub).toBe(
            base.find((h) => h.year === 2025)!.withClub + 1
        );
    });

    it('puts a log entry from 2026-01-01 in 2026, and one from the day before in 2025', () => {
        const ids = jacob2026().films.log.map((l) => l.imdbID);
        expect(ids[0]).toBe('tt9000001');
        expect(ids).not.toContain('tt9000000');
    });

    it('marks a logged club film as a club film without making it one', () => {
        const logged = jacob2026().films.log.find((l) => l.imdbID === fisher.imdbID)!;
        expect(logged.isClubFilm).toBe(true);
        expect(logged.title).toBe('The Fisher King');
        expect(jacob2026().films.club.filter((f) => f.imdbID === fisher.imdbID)).toHaveLength(1);
    });

    it('summarizes their club scores against the room', () => {
        const { scores } = jacob2026();
        expect(scores!.average).toBeCloseTo(40.5 / 7);
        expect(scores!.count).toBe(7);
        expect(scores!.highest).toMatchObject({ film: { imdbID: z.imdbID }, score: 8 });
        // The popcorn pod's 3 is lower, but a pod is never a least favourite.
        expect(scores!.lowest).toMatchObject({ film: { imdbID: narcissus.imdbID }, score: 4.5 });
        expect(
            Object.fromEntries(
                scores!.distribution.filter((d) => d.count).map((d) => [d.score, d.count])
            )
        ).toEqual({ 3: 1, 4: 1, 5: 2, 7: 2, 8: 1 });
        expect(scores!.logAverage).toBe(7);
        expect(scores!.logCount).toBe(3);
    });

    it('lists their picks without scoring them', () => {
        expect(jacob2026().picks!.map((f) => f.imdbID)).toEqual([irma.imdbID, nadja.imdbID]);
    });

    describe('their best pick of all their years', () => {
        // Jacob's picks, one a year from 2022, each a flat score from the room.
        const pick = (year: number, score: number, month = 1) =>
            film(`tt${year}0${month}`, `${year}/${month}`, `${month}/1/${year}`, 'Jacob', [
                ...four(score, score, score, score),
                // A guest's 0 doesn't move a member's average.
                makeRating({ user: 'greg', score: 0 }),
            ]);
        const bestIn = (year: number, ...picks: Film[]) =>
            buildMemberRetrospective(year, 'Jacob', { ...sources, films: picks, watched: {} }, NOW)
                ?.bestPick;

        it('marks the year whose pick the members scored highest, later years included', () => {
            const picks = [pick(2022, 6), pick(2023, 8), pick(2024, 7)];
            expect(bestIn(2023, ...picks)).toEqual({ films: [picks[1]], average: 8, tied: false });
            expect(bestIn(2022, ...picks)).toBeNull();
            expect(bestIn(2024, ...picks)).toBeNull();
        });

        it('averages each film over the members with the club the year it was watched', () => {
            // Gabe joined in 2023: his 10 on the 2022 pick is left out.
            const early = pick(2022, 7);
            early.movieClubInfo!.clubRatings[1] = makeRating({ user: 'gabe', score: 10 });
            const picks = [early, pick(2023, 7.2), pick(2024, 6)];
            expect(bestIn(2023, ...picks)?.average).toBe(7.2);
        });

        it('says when another pick shares the highest average, this year or another', () => {
            const picks = [pick(2022, 8), pick(2023, 8, 1), pick(2023, 8, 2), pick(2024, 6)];
            expect(bestIn(2023, ...picks)).toEqual({
                films: [picks[1], picks[2]],
                average: 8,
                tied: true,
            });
            expect(bestIn(2022, ...picks)).toMatchObject({ films: [picks[0]], tied: true });
        });

        it('needs three scored picks over more than one year', () => {
            expect(bestIn(2023, pick(2022, 6), pick(2023, 8))).toBeNull();
            expect(bestIn(2023, pick(2023, 6, 1), pick(2023, 8, 2), pick(2023, 7, 3))).toBeNull();
        });
    });

    it('finds where they broke from the room', () => {
        const { breakaway } = jacob2026();
        expect(breakaway!.film.imdbID).toBe(odyssey.imdbID);
        expect(breakaway!.othersAverage).toBeCloseTo(6.45);
        expect(breakaway!.divergence).toBeCloseTo(-3.45);
    });

    it('falls back to a split room when they were never furthest apart', () => {
        // 9, 8, 5.5, 6: Andy's 9 is furthest out, but Jacob wasn't with any
        // majority either, so it's still his. Nothing else counts for him.
        const split = film('tt2700001', 'Split', '2/2/27', 'Andy', four(9, 8, 5.5, 6));
        const together = film('tt2700002', 'Together', '3/3/27', 'Gabe', four(6, 6, 6.5, 2));
        const year = { ...sources, films: [split, together], watched: {} };
        const jacob = buildMemberRetrospective(2027, 'jacob', year, NOW)!;
        expect(jacob.breakaway!.film.imdbID).toBe(split.imdbID);
        expect(jacob.breakaway!.divergence).toBeCloseTo(5.5 - 23 / 3);
    });

    it('never gives a film to the ones who were with the group', () => {
        // Irma Vep went 7, 4.5, 7, 7: Gabe's 4.5 is the breakaway. Andy's 7 sits
        // 0.83 above "everyone else" only because Gabe drags that average down.
        const gabe = buildMemberRetrospective(2026, 'gabe', sources, NOW)!;
        expect(gabe.breakaway!.film.imdbID).toBe(irma.imdbID);
        expect(gabe.breakaway!.divergence).toBeCloseTo(-2.5);
        // Andy never stood apart on any film this year, so there's no slide.
        expect(buildMemberRetrospective(2026, 'andy', sources, NOW)!.breakaway).toBeNull();
    });

    describe('where their favourite sits among all their scores', () => {
        const placeOf = (year: number, extra: Film[] = []) =>
            buildMemberRetrospective(
                year,
                'jacob',
                { ...sources, films: [...films, ...extra] },
                NOW
            )!.scores!.highestPlace;
        const earlier = (imdbID: string, jacob: number) =>
            film(imdbID, imdbID, '03/01/2024', 'Andy', [
                makeRating({ user: 'jacob', score: jacob }),
            ]);

        it('places it among every year they scored, ties included', () => {
            // Z's 8 tops his eight scores, 2025's two among them; the pod's isn't one.
            expect(placeOf(2026)).toEqual({ place: 1, tied: 0, of: 8 });
            expect(placeOf(2026, [earlier('tt2400001', 8)])).toEqual({
                place: 1,
                tied: 1,
                of: 9,
            });
            expect(placeOf(2026, [earlier('tt2400001', 9)])).toEqual({
                place: 2,
                tied: 0,
                of: 9,
            });
        });

        it('says nothing once it falls out of their top quarter', () => {
            // Two higher of eleven: third is past a quarter.
            expect(placeOf(2026, [earlier('tt2400001', 9), earlier('tt2400002', 8.5)])).toBeNull();
        });

        it('says nothing when every score they gave is this year’s', () => {
            const only = { ...sources, films: films2026, watched: {} };
            expect(
                buildMemberRetrospective(2026, 'jacob', only, NOW)!.scores!.highestPlace
            ).toBeNull();
        });
    });

    describe('you and the world', () => {
        // IMDb's ratings, out of ten; on the club's nine, Odyssey is 7.65.
        const imdb: Record<string, string> = {
            [irma.imdbID]: '7.0', // Jacob's 7: 0.7 above
            [narcissus.imdbID]: '7.4', // 4.5: 2.16 below
            [fisher.imdbID]: '7.5', // 7.5: 0.75 above
            [z.imdbID]: '8.1', // 8: 0.71 above
            [odyssey.imdbID]: '8.5', // 3: 4.65 below, but it's his breakaway
            [nadja.imdbID]: 'N/A',
        };
        const rated = (thing = '8.2') => ({
            ...sources,
            films: films.map((f) => (imdb[f.imdbID] ? { ...f, imdbRating: imdb[f.imdbID] } : f)),
            summaries: {
                ...summaries,
                tt9000001: { ...summaries.tt9000001, imdbRating: thing }, // his 8
            },
        });
        const worldOf = (year: RetrospectiveSources) =>
            buildMemberRetrospective(2026, 'jacob', year, NOW)!.world;

        it('takes whichever film sat further from their usual gap, never the breakaway’s', () => {
            // Their gaps average −0.56; Black Narcissus's −2.16 is further
            // from that than The Fisher King's +0.75.
            expect(worldOf(rated())).toMatchObject({
                film: { imdbID: narcissus.imdbID, title: 'Black Narcissus', isClubFilm: true },
                score: 4.5,
                imdb: 7.4,
                warmer: false,
                source: 'club',
            });
        });

        it('leaves their favourite to its own slide', () => {
            // Z at 6.0 is 5.4 on ours: his 8 would be 2.6 above, the widest gap.
            const lowZ = rated();
            lowZ.films = lowZ.films.map((f) =>
                f.imdbID === z.imdbID ? { ...f, imdbRating: '6.0' } : f
            );
            expect(worldOf(lowZ)!.film.imdbID).toBe(narcissus.imdbID);
        });

        it('can find it on their log', () => {
            // The Thing at 5.0 is 4.5 on ours: his 8 is 3.5 above.
            expect(worldOf(rated('5.0'))).toMatchObject({
                film: { imdbID: 'tt9000001', title: 'The Thing', isClubFilm: false },
                score: 8,
                imdb: 5,
                warmer: true,
                source: 'log',
            });
        });

        it('needs four films IMDb rated', () => {
            // Black Narcissus, The Odyssey and The Thing: three.
            const few = rated();
            few.films = few.films.map((f) =>
                [z.imdbID, fisher.imdbID, irma.imdbID].includes(f.imdbID)
                    ? { ...f, imdbRating: undefined }
                    : f
            );
            expect(worldOf(few)).toBeNull();
        });
    });

    it('reads their log: busiest month, week streak, and films nobody else saw', () => {
        const { log } = jacob2026();
        expect(log!.busiestMonth).toEqual({ months: [0], count: 3 });
        expect(log!.longestWeekStreak).toBe(3);
        expect(log!.first.imdbID).toBe('tt9000001');
        expect(log!.last.imdbID).toBe('tt9000004');
        // The Thing and Halloween; not the shared film, not the club film.
        expect(log!.solo).toBe(2);
    });

    it('does not count a film they watched with another member as theirs alone', () => {
        const withJoey = {
            ...sources,
            watched: {
                ...sources.watched,
                Jacob: jacobLog.map((e) =>
                    e.imdbID === 'tt9000002' ? { ...e, blurb: 'At the Heights with Joey.' } : e
                ),
            },
        };
        expect(buildMemberRetrospective(2026, 'jacob', withJoey, NOW)!.log!.solo).toBe(1);
    });

    it('reads taste across both sources, and countries from club films alone', () => {
        const { taste } = jacob2026();
        expect(taste!.genres[0]).toEqual({ name: 'Drama', count: 9 });
        expect(taste!.genres.find((g) => g.name === 'Horror')).toEqual({
            name: 'Horror',
            count: 2,
        });
        expect(taste!.countries.reduce((n, c) => n + c.count, 0)).toBe(7);
    });

    describe('people', () => {
        const credits: Record<string, ListFilmSummary> = {
            tt9000001: {
                ...summaries.tt9000001,
                crew: [
                    { name: 'John Carpenter', job: 'Director', profileUrl: 'carpenter.jpg' },
                    { name: 'Bill Lancaster', job: 'Screenplay' },
                    { name: 'Dean Cundey', job: 'Director of Photography' },
                ],
                cast: [
                    { name: 'Kurt Russell', character: 'MacReady' },
                    { name: 'Maggie Cheung', character: 'A cameo' },
                    { name: 'Old Footage', character: 'Self (archive footage)' },
                ],
            },
            tt9000002: {
                ...summaries.tt9000002,
                crew: [
                    { name: 'John Carpenter', job: 'Director' },
                    { name: 'John Carpenter', job: 'Writer' },
                    { name: 'Dean Cundey', job: 'Director of Photography' },
                    { name: 'Dean Cundey', job: 'Story' },
                ],
                cast: [
                    { name: 'Jamie Lee Curtis', character: 'Laurie' },
                    { name: 'Kurt Russell', character: 'A cameo' },
                    { name: 'Old Footage', character: 'Self (archive footage)' },
                ],
            },
        };
        const withCredits = (watched = sources.watched) =>
            buildMemberRetrospective(2026, 'jacob', { ...sources, watched, credits }, NOW)!;

        it('counts directors from the slim summaries, and cast from club films', () => {
            const { people } = jacob2026();
            expect(people!.directors).toEqual([
                expect.objectContaining({ name: 'John Carpenter', withClub: 0, onOwn: 2 }),
            ]);
            // Irma Vep and Nadja, both with the club.
            expect(people!.cast).toEqual([
                expect.objectContaining({ name: 'Maggie Cheung', withClub: 2, onOwn: 0 }),
            ]);
        });

        it('counts cast and crew from fetched credits, each person once', () => {
            const { people } = withCredits();
            // A writer-director is a director, and not counted again as a writer.
            expect(people!.directors.map((p) => p.name)).toEqual(['John Carpenter']);
            expect(people!.directors[0].profileUrl).toBe('carpenter.jpg');
            // Club films and log films together; archive footage doesn't count.
            expect(people!.cast).toEqual([
                expect.objectContaining({ name: 'Maggie Cheung', withClub: 2, onOwn: 1 }),
                expect.objectContaining({ name: 'Kurt Russell', withClub: 0, onOwn: 2 }),
            ]);
            expect(people!.cast[1].films.map((f) => [f.film.title, f.character])).toEqual([
                ['The Thing', 'MacReady'],
                ['Halloween', 'A cameo'],
            ]);
            // His scores: 8 on The Thing, 6 on Halloween; his log averages 7.
            expect(people!.cast[1].films.map((f) => f.score)).toEqual([8, 6]);
            expect(people!.cast[1].average).toBe(7);
            expect(people!.logAverage).toBe(7);
            const [cundey] = people!.crew;
            expect(cundey).toMatchObject({
                name: 'Dean Cundey',
                roles: ['Writer', 'Cinematographer'],
            });
            expect(cundey.films.map((f) => [f.film.imdbID, f.roles])).toEqual([
                ['tt9000001', ['Cinematographer']],
                ['tt9000002', ['Writer', 'Cinematographer']],
            ]);
        });

        it('needs more than three films on their log', () => {
            const short = jacobLog.filter((e) => e.imdbID !== 'tt9000004');
            expect(withCredits({ ...sources.watched, Jacob: short }).people).toBeNull();
            // A rewatch is the same film again.
            const rewatched = [...short, { ...short[0], watchDate: '2026-11-01' }];
            expect(withCredits({ ...sources.watched, Jacob: rewatched }).people).toBeNull();
        });

        it('names the log films whose credits the page should fetch', () => {
            expect(logFilmsForPeople(2026, 'jacob', sources).sort()).toEqual([
                'tt9000001',
                'tt9000002',
                'tt9000004',
            ]);
            expect(
                logFilmsForPeople(2026, 'jacob', {
                    ...sources,
                    watched: { Jacob: jacobLog.slice(1) },
                })
            ).toEqual([]);
        });
    });

    it('collects their words', () => {
        const { words } = jacob2026();
        expect(words!.count).toBe(3);
        expect(words!.longest.imdbID).toBe(nadja.imdbID);
        expect(words!.mostReacted!.imdbID).toBe('tt9000001');
        // Highest scores first; with only three reviews there's no separate lowest.
        expect(words!.highlights.map((r) => r.imdbID)).toEqual([
            'tt9000001',
            nadja.imdbID,
            odyssey.imdbID,
        ]);
    });

    it('collects trophies received and given in the year', () => {
        expect(jacob2026().trophies!.received).toEqual([]);
        expect(jacob2026().trophies!.given.map((t) => t.recipient)).toEqual(['Gabe']);
        const joey = buildMemberRetrospective(2026, 'Joey', sources, NOW)!;
        expect(joey.trophies!.received).toHaveLength(2);
    });

    it('lists the lists they made that year, by the reader’s calendar', () => {
        expect(jacob2026().lists!.map((l) => l.id)).toEqual(['jacob-2026']);
        expect(
            buildMemberRetrospective(2026, 'Gabe', sources, NOW)!.lists!.map((l) => l.id)
        ).toEqual(['gabe-nye']);
    });

    it('fills the closing card', () => {
        const { closing, scores } = jacob2026();
        expect(closing).toMatchObject({ films: 11, averageGiven: scores!.average, trophies: 0 });
        expect(closing.favourite).toMatchObject({ film: { imdbID: z.imdbID }, score: 8 });
    });

    it('gives a club-only member a shorter report, with every closing figure', () => {
        const andy = buildMemberRetrospective(2026, 'Andy', sources, NOW)!;
        expect(andy.count.onOwn).toBe(0);
        expect(andy.log).toBeNull();
        expect(andy.words).toBeNull();
        expect(andy.lists).toBeNull();
        expect(andy.trophies!.given.map((t) => t.recipient)).toEqual(['Joey']);
        expect(andy.closing.films).toBe(7);
        expect(andy.closing.averageGiven).not.toBeNull();
        expect(andy.closing.favourite!.film.imdbID).toBe(irma.imdbID);
    });

    it('gives guests no report of their own', () => {
        expect(buildMemberRetrospective(2026, 'Greg', sources, NOW)).toBeNull();
        expect(club2026().roster.map((m) => m.name)).not.toContain('Greg');
    });

    it('returns null for a member with nothing in the year, or no such member', () => {
        expect(buildMemberRetrospective(2026, 'Mark', sources, NOW)).toBeNull();
        expect(buildMemberRetrospective(2024, 'Jacob', sources, NOW)).toBeNull();
        expect(buildMemberRetrospective(2026, 'Nobody', sources, NOW)).toBeNull();
    });
});

describe('busiestMonth', () => {
    it('names every month tied for the most, earliest first', () => {
        expect(busiestMonth([2, 0, 2, 5, 0])).toEqual({ months: [0, 2], count: 2 });
    });

    it('names the one month when nothing ties it', () => {
        expect(busiestMonth([4, 4, 1])).toEqual({ months: [4], count: 2 });
    });

    it('has nothing to say about no dates', () => {
        expect(busiestMonth([])).toBeNull();
    });
});

describe('longestWeekStreak', () => {
    it('counts Monday-to-Sunday weeks in a row', () => {
        // Sun 4 Jan and Mon 5 Jan are different weeks; then a gap.
        expect(longestWeekStreak(['2026-01-04', '2026-01-05', '2026-01-12', '2026-02-02'])).toBe(3);
        expect(longestWeekStreak(['2026-01-05', '2026-01-06'])).toBe(1);
        expect(longestWeekStreak([])).toBe(0);
    });
});

describe('ageOn', () => {
    it('counts a birthday only once it has come', () => {
        expect(ageOn('1964-09-02', new Date(Date.UTC(2026, 8, 1)))).toBe(61);
        expect(ageOn('1964-09-02', new Date(Date.UTC(2026, 8, 2)))).toBe(62);
        expect(ageOn('nope', new Date())).toBeNull();
    });
});

describe('ageTwin', () => {
    const on = new Date(Date.UTC(2026, 11, 7));
    const people: Record<number, PersonInfo> = {
        1: { tmdbId: 1, name: 'Star', birthday: '1964-09-02', profileUrl: 'star.jpg' },
        2: { tmdbId: 2, name: 'Bit Part', birthday: '1964-01-01' },
        3: { tmdbId: 3, name: 'Elder', birthday: '1950-01-01' },
        4: { tmdbId: 4, name: 'Late', birthday: '1964-03-03', deathday: '2020-01-01' },
        5: { tmdbId: 5, name: 'Regular', birthday: '1964-05-05' },
    };
    const personOf = (id: number) => people[id];
    /** A film with `cast` billed in that order, each resolvable to the id beside them. */
    const castFilm = (votes: string, cast: [string, number][]) =>
        makeFilm({
            imdbVotes: votes,
            cast: cast.map(([name]) => ({ name, character: 'Someone' })),
            personProfiles: Object.fromEntries(
                cast.map(([name, tmdbId]) => [name.toLowerCase(), { tmdbId }])
            ),
        });

    it('finds the living actor of that age billed highest on the most watched film', () => {
        const famous = castFilm('300,000', [
            ['Elder', 3],
            ['Star', 1],
        ]);
        const obscure = castFilm('2,000', [
            ['Bit Part', 2],
            ['Late', 4],
        ]);
        const twin = ageTwin([famous, obscure], 62, on, { personOf, stars: [] })!;
        expect(twin.name).toBe('Star');
        expect(twin.profileUrl).toBe('star.jpg');
        expect(twin.film.title).toBe(famous.title);
    });

    it('adds up every film they were in, and names the one they stood out in', () => {
        const big = castFilm('100,000', [['Star', 1]]);
        const small = castFilm('40,000', [['Regular', 5]]);
        const again = castFilm('80,000', [['Regular', 5]]);
        const twin = ageTwin([big, small, again], 62, on, { personOf, stars: [] })!;
        expect(twin.name).toBe('Regular');
        expect(twin.film.title).toBe(again.title);
    });

    it('takes the nearest age when nobody living is that age, and says how old they are', () => {
        const film = castFilm('10', [
            ['Late', 4],
            ['Elder', 3],
        ]);
        expect(ageTwin([film], 76, on, { personOf, stars: [] })).toMatchObject({
            name: 'Elder',
            age: 76,
        });
        expect(ageTwin([film], 74, on, { personOf, stars: [] })).toMatchObject({
            name: 'Elder',
            age: 76,
        });
        // Nearer outweighs better known.
        const both = castFilm('900,000', [
            ['Elder', 3],
            ['Star', 1],
        ]);
        expect(ageTwin([both], 66, on, { personOf, stars: [] })!.name).toBe('Star');
    });

    it('has nobody when no one living is within ten years', () => {
        const film = castFilm('10', [
            ['Late', 4],
            ['Elder', 3],
        ]);
        expect(ageTwin([film], 62, on, { personOf, stars: [] })).toBeNull();
    });

    describe('steered to stars', () => {
        const star = (tmdbId: number, name: string, birthday: string): AgeTwinStar => ({
            tmdbId,
            name,
            birthday,
            profileUrl: `${name}.jpg`,
            knownFor: { title: `${name}'s Big One`, year: '1999' },
        });
        // Not in `people`: a star needs no birthday from the club's data.
        const stars = [star(10, 'Seen Star', '1963-01-01'), star(11, 'Fill Star', '1964-01-01')];

        it('takes a star from their films over anyone else their age', () => {
            const film = castFilm('900,000', [
                ['Star', 1],
                ['Seen Star', 10],
            ]);
            expect(ageTwin([film], 63, on, { personOf, stars })).toMatchObject({
                name: 'Seen Star',
                age: 63,
                profileUrl: 'Seen Star.jpg',
                film: { title: film.title },
                seen: true,
            });
        });

        it("takes a star their age they hadn't seen over one they had a year off", () => {
            const film = castFilm('900,000', [['Seen Star', 10]]);
            expect(ageTwin([film], 62, on, { personOf, stars })).toMatchObject({
                name: 'Fill Star',
                age: 62,
                seen: false,
            });
        });

        it('prefers the star they saw at the same age', () => {
            const sameAge = [
                star(10, 'Seen Star', '1964-01-01'),
                star(11, 'Fill Star', '1964-01-01'),
            ];
            const film = castFilm('10', [['Seen Star', 10]]);
            expect(ageTwin([film], 62, on, { personOf, stars: sameAge })!.name).toBe('Seen Star');
        });

        it('fills in with the star nearest their age when their films have none', () => {
            const film = castFilm('900,000', [['Star', 1]]);
            expect(ageTwin([film], 62, on, { personOf, stars })).toMatchObject({
                name: 'Fill Star',
                age: 62,
                film: { title: "Fill Star's Big One", year: '1999' },
                seen: false,
            });
        });

        it('falls back on anyone from their films when no star is near', () => {
            const film = castFilm('10', [['Elder', 3]]);
            expect(ageTwin([film], 76, on, { personOf, stars })!.name).toBe('Elder');
        });

        it('counts the cast of a log film', () => {
            const film = {
                title: 'Logged',
                year: '2001',
                imdbID: 'tt9',
                poster: null,
                stills: [],
                isClubFilm: false,
            };
            const twin = ageTwin([], 63, on, {
                personOf,
                stars,
                logged: [{ film, cast: [{ name: 'Seen Star', tmdbId: 10 }] }],
            })!;
            expect(twin).toMatchObject({
                name: 'Seen Star',
                film: { title: 'Logged' },
                seen: true,
            });
        });
    });
});

describe('filmAge', () => {
    /** `n` films released in `released`, each scored `score`, watched `ago` years back. */
    const films = (n: number, released: number, score: number | null, ago = 0) =>
        Array.from(
            { length: n },
            (_, i): AgeInput<string> => ({
                item: `${released}-${score}-${ago}-${i}`,
                released,
                score,
                ago,
            })
        );

    it('ages them by the median release year of the films they liked, anchored at sixteen', () => {
        const age = filmAge([...films(7, 1980, 9), ...films(5, 2020, 8)], 2026)!;
        expect(age.peakYear).toBe(1980);
        expect(age.age).toBe(2026 - 1980 + 16);
        expect(age.films).toBe(12);
        expect(age.through).toBe(2026);
        expect(age.span).toEqual({ from: 1980, to: 2020 });
    });

    it('counts only the films they scored eight or more', () => {
        // Outnumbered by far, but the only films they liked.
        const age = filmAge([...films(30, 2015, 7.5), ...films(10, 1960, 8)], 2026)!;
        expect(age.peakYear).toBe(1960);
        expect(age.films).toBe(10);
    });

    it('leaves out films they logged without a score', () => {
        const age = filmAge([...films(20, 2015, null), ...films(10, 1960, 9)], 2026)!;
        expect(age.peakYear).toBe(1960);
    });

    it('counts every year they scored films in alike', () => {
        const age = filmAge([...films(6, 2010, 8), ...films(8, 1950, 8, 3)], 2026)!;
        expect(age.films).toBe(14);
        expect(age.peakYear).toBe(1950);
    });

    it('is a median, so one very old film moves nothing', () => {
        const age = filmAge([...films(12, 2000, 8), ...films(1, 1910, 10)], 2026)!;
        expect(age.peakYear).toBe(2000);
    });

    it('has no age with too few films they liked', () => {
        expect(filmAge([...films(2, 2010, 8), ...films(2, 1990, 8, 2)], 2026)).toBeNull();
        expect(filmAge(films(40, 2010, 7.5), 2026)).toBeNull();
    });

    it('keeps the age within reason either way', () => {
        expect(filmAge(films(12, 2026, 8), 2026)!.age).toBe(18);
        expect(filmAge(films(12, 1900, 8), 2026)!.age).toBe(99);
    });

    it('shelves their three highest scored, from any year, with their scores', () => {
        const inputs: AgeInput<string>[] = [
            ...films(8, 1981, 8),
            { item: 'loved', released: 2019, score: 10, ago: 4 },
            { item: 'liked', released: 1931, score: 9, ago: 0 },
            { item: 'last year', released: 1990, score: 8.5, ago: 1 },
            { item: 'this year', released: 2001, score: 8.5, ago: 0 },
            ...films(4, 2020, 8),
        ];
        expect(filmAge(inputs, 2026)!.shelf).toEqual([
            { item: 'loved', score: 10 },
            { item: 'liked', score: 9 },
            // A tie goes to the more recently watched.
            { item: 'this year', score: 8.5 },
        ]);
    });

    it('keeps every film over the line, in the shelf’s order, and nothing under it', () => {
        const inputs: AgeInput<string>[] = [
            ...films(4, 1981, 8),
            { item: 'loved', released: 2019, score: 10, ago: 4 },
            { item: 'meh', released: 1990, score: 7.5, ago: 0 },
            { item: 'unscored', released: 1990, score: null, ago: 0 },
        ];
        const age = filmAge(inputs, 2026)!;
        expect(age.liked).toHaveLength(5);
        expect(age.liked.slice(0, 3)).toEqual(age.shelf);
        expect(age.liked[0]).toEqual({ item: 'loved', score: 10 });
        expect(age.liked.map((l) => l.item)).not.toContain('meh');
    });
});

describe('leadOf', () => {
    it('takes the first billed part with a name, skipping anyone playing themselves', () => {
        const lead = leadOf(
            makeFilm({
                imdbID: 'tt9900001',
                cast: [
                    { name: 'A Host', character: 'Self' },
                    { name: 'Jean Actor', character: 'Marie (voice)' },
                ],
            })
        );
        expect(lead).toEqual({
            name: 'Marie',
            actor: 'Jean Actor',
            quote: null,
            still: null,
            focus: null,
        });
    });

    it('has none without a named part', () => {
        expect(leadOf(makeFilm({ imdbID: 'tt9900002', cast: [{ name: 'X' }] }))).toBeNull();
    });

    it('takes what was set by hand over the cast list', () => {
        const lead = leadOf(
            makeFilm({
                imdbID: 'tt0093342',
                cast: [{ name: 'Babek Ahmadpour', character: 'Ahmad Ahmadpour' }],
            })
        )!;
        expect(lead.name).toBe('Ahmad');
        expect(lead.actor).toBe('Babek Ahmadpour');
        expect(lead.still).toMatch(/^https:\/\/image\.tmdb\.org\//);
        expect(lead.quote).toMatch(/notebook/);
        expect(lead.focus).toEqual({ x: expect.any(Number), y: expect.any(Number) });
    });
});

describe('the fantasy roster', () => {
    // Jacob's favourites: this one in 2024, Last of 2025 in 2025, Z in 2026.
    const firstYear = film('tt2400001', 'First Year', '03/01/2024', 'Andy', four(5, 5, 9, 5), {
        cast: [{ name: 'Early Lead', character: 'Ida' }],
        director: 'Jane Picker',
        country: 'Greece',
    });
    const withCast = (extra: Film[]): RetrospectiveSources => ({
        ...sources,
        films: [
            ...extra,
            ...sources.films.map((f) =>
                f.imdbID === lastOf2025.imdbID
                    ? { ...f, cast: [{ name: 'Old Lead', character: 'Gus (as a boy)' }] }
                    : f
            ),
        ],
    });

    it('drafts their character from each year through this one, numbered by the club’s count', () => {
        const roster = buildMemberRetrospective(2026, 'jacob', withCast([firstYear]), NOW)!.persona
            .roster!;
        // Named for the first pick's director, and the member's nickname.
        expect(roster.team).toMatch(/^Picker \w+$/);
        expect(roster.picks.map((p) => [p.year, p.number, p.character.name, p.score])).toEqual([
            [2024, 1, 'Ida', 9],
            [2025, 3, 'Gus', 6],
            [2026, 7, 'The Deputy', 8],
        ]);
    });

    it('is coached by their age twin', () => {
        // Enough films they liked for a film age, so a twin; scored under
        // their favourite, so it stays 2024's pick.
        const liked = [1, 2, 3, 4, 5].map((n) =>
            film(`tt240010${n}`, `Liked ${n}`, `0${n}/02/2024`, 'Andy', four(5, 5, 8, 5), {
                year: '1980',
            })
        );
        const report = buildMemberRetrospective(
            2026,
            'jacob',
            withCast([firstYear, ...liked]),
            NOW
        )!;
        expect(report.persona.age!.twin).not.toBeNull();
        expect(report.persona.roster!.coach).toEqual(report.persona.age!.twin);
    });

    it('leaves out later years, and fields no team of fewer than three', () => {
        expect(
            buildMemberRetrospective(2025, 'jacob', withCast([firstYear]), NOW)!.persona.roster
        ).toBeNull();
        expect(
            buildMemberRetrospective(2026, 'jacob', withCast([]), NOW)!.persona.roster
        ).toBeNull();
        expect(jacob2026().persona.roster).toBeNull();
    });
    it('goes by the name the member gave their team, on their profile', () => {
        const named = withCast([firstYear]);
        named.members = named.members.map((m) =>
            m.name === 'Jacob' ? { ...m, teamName: 'Real Criterion' } : m
        );
        const roster = buildMemberRetrospective(2026, 'jacob', named, NOW)!.persona.roster!;
        expect(roster.team).toBe('Real Criterion');
        expect(roster.custom).toBe(true);
        expect(roster.generated).toMatch(/^Picker \w+$/);
    });
});
