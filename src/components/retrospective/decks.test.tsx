import { fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { clubDeck, memberDeck } from './decks';

// The roster slide offers a rename to its member, signed in; here nobody is.
jest.mock('../../auth/GoogleAuth', () => ({
    useClubAuth: () => ({
        status: 'signed-out',
        member: null,
        admin: false,
        canEditAs: () => false,
        withToken: jest.fn(),
    }),
}));
jest.mock('../../auth/GoogleSignInButton', () => () => null);
import { FEATURED_CLUB_REVIEWS } from '../../config/retrospective';
import {
    buildClubRetrospective,
    buildMemberRetrospective,
    type PersonJob,
    type RepeatFilm,
    type RepeatPerson,
    type RetrospectiveSources,
} from '../../utils/retrospectiveUtils';
import {
    makeClubInfo,
    makeFilm,
    makeMember,
    makeRating,
    makeTrophy,
} from '../../test-utils/factories';
import type { ClubRating } from '../../types/film';

const NOW = new Date('2026-11-14T12:00:00Z');

const four = (a: number, g: number, ja: number, jo: number, blurb?: string): ClubRating[] => [
    makeRating({ user: 'andy', score: a }),
    makeRating({ user: 'gabe', score: g }),
    makeRating({ user: 'jacob', score: ja, blurb: blurb ?? null }),
    makeRating({ user: 'joey', score: jo }),
];

const films = [
    makeFilm({
        imdbID: 'tt0000101',
        title: 'First',
        year: '1960',
        country: 'France',
        actors: 'Someone Famous, An Old Friend',
        backdropImages: ['https://example.com/a1.jpg', 'https://example.com/a2.jpg'],
        movieClubInfo: makeClubInfo({
            selector: 'Jacob',
            watchDate: '1/2/26',
            clubRatings: four(7, 6, 8, 6, 'A long review of the first film.'),
            trophyNotes: 'Joey gets togetherness trophy',
        }),
    }),
    makeFilm({
        imdbID: 'tt0000102',
        title: 'Second',
        year: '1990',
        actors: 'Someone Famous',
        cast: [{ name: 'A Real Person', character: 'Self' }],
        movieClubInfo: makeClubInfo({
            selector: 'Andy',
            watchDate: '5/2/26',
            clubRatings: [...four(5, 5, 5, 5), makeRating({ user: 'greg', score: 9 })],
        }),
    }),
    makeFilm({
        imdbID: 'tt0000103',
        title: 'Earlier',
        actors: 'An Old Friend',
        movieClubInfo: makeClubInfo({ watchDate: '5/2/25', clubRatings: four(5, 5, 5, 5) }),
    }),
    // A popcorn pod nobody has met for yet.
    makeFilm({
        imdbID: 'tt0000104',
        title: 'In Theaters',
        popcornPod: true,
        movieClubInfo: makeClubInfo({ watchDate: null, clubRatings: [] }),
    }),
];

const sources: RetrospectiveSources = {
    films,
    watched: {
        Jacob: [
            {
                imdbID: 'tt0000900',
                watchDate: '2026-03-01',
                score: 7,
                scoreQualifier: null,
                blurb: 'Logged and loved.',
                updatedAt: '2026-03-01T00:00:00Z',
            },
            {
                imdbID: 'tt0000101',
                watchDate: '2026-03-09',
                score: 8,
                scoreQualifier: null,
                blurb: null,
                updatedAt: '2026-03-09T00:00:00Z',
            },
        ],
        Gabe: [
            {
                imdbID: 'tt0000900',
                watchDate: '2026-04-01',
                score: 6,
                scoreQualifier: null,
                blurb: 'Logged and liked well enough.',
                updatedAt: '2026-04-01T00:00:00Z',
            },
            // A fourth entry, so the year clears the off-docket bar.
            {
                imdbID: 'tt0000901',
                watchDate: '2026-04-12',
                score: 5,
                scoreQualifier: null,
                blurb: null,
                updatedAt: '2026-04-12T00:00:00Z',
            },
        ],
    },
    summaries: {
        tt0000900: { imdbID: 'tt0000900', title: 'Logged', year: '2001', poster: null },
    },
    trophies: {
        tt0000102: [makeTrophy({ recipient: 'Jacob', awardedAt: '2026-05-03T12:00:00Z' })],
    },
    responses: {
        threads: { 'log-Jacob-tt0000900': { reactions: { love: ['Gabe'] }, comments: [] } },
    },
    lists: [
        {
            id: 'a-list',
            name: 'A List',
            owner: 'Jacob',
            description: null,
            createdAt: '2026-06-01T12:00:00Z',
            entries: [],
        },
    ],
    members: [
        makeMember({ name: 'Andy', queue: 3 }),
        makeMember({ name: 'Gabe', queue: 4 }),
        makeMember({ name: 'Jacob', queue: 2, title: 'Technologist' }),
        makeMember({ name: 'Joey', queue: 1 }),
        makeMember({ name: 'Greg', title: 'Intern' }),
    ],
};

const renderSlide = (node: React.ReactNode) =>
    render(<MemoryRouter>{node}</MemoryRouter>).container.textContent;

describe('retrospective decks', () => {
    it('renders every slide of the club deck', () => {
        const deck = clubDeck(buildClubRetrospective(2026, sources, NOW));
        expect(deck.map((s) => s.id)).toEqual([
            'title',
            'count',
            'calendar',
            'places',
            'together',
            'favourites',
            'picks',
            'popcorn-pods',
            'popcorn-pod-fact',
            'faces',
            'themselves',
            'returning',
            'trophies',
            'off-docket',
            'words',
            'closing',
        ]);
        deck.forEach((slide) => expect(renderSlide(slide.node)).toBeTruthy());
        expect(renderSlide(deck[deck.length - 1].node)).toContain('Greg, our intern,');
        expect(renderSlide(deck.find((s) => s.id === 'themselves')!.node)).toContain(
            'credited cast memberplayed themselves'
        );
    });

    it('renders every slide of a member deck', () => {
        const report = buildMemberRetrospective(2026, 'Jacob', sources, NOW)!;
        const deck = memberDeck(report, [], '#7dd3fc');
        expect(deck.map((s) => s.id)).toEqual([
            'title',
            'count',
            'favourites',
            'scores',
            'picks',
            'breakaway',
            'standout',
            'log',
            'taste',
            'words',
            'shelf',
            'closing',
            'sendoff',
        ]);
        deck.forEach((slide) => expect(renderSlide(slide.node)).toBeTruthy());
    });

    it('gives a member a slide for each kind of person they kept coming back to', () => {
        const report = buildMemberRetrospective(2026, 'Jacob', sources, NOW)!;
        const film = (imdbID: string, title: string) => ({
            film: { imdbID, title, year: '1982', poster: null, stills: [], isClubFilm: false },
            withClub: false,
            score: null as number | null,
        });
        const thing = film('tt9000001', 'The Thing');
        const halloween = film('tt9000002', 'Halloween');
        const fog = film('tt9000003', 'The Fog');
        const person = (name: string, films: RepeatFilm[]): RepeatPerson => ({
            name,
            roles: [...new Set(films.flatMap((f) => f.roles))],
            withClub: 0,
            onOwn: films.length,
            films,
            average: null,
            profileUrl: null,
        });
        const director = person(
            'John Carpenter',
            [thing, halloween, fog, thing, halloween, fog].map((f, i) => ({
                ...f,
                film: { ...f.film, imdbID: `${f.film.imdbID}-${i}` },
                roles: ['Director'],
            }))
        );
        const actor = {
            ...person('Kurt Russell', [
                { ...thing, roles: ['Actor'], character: 'MacReady', score: 8 },
                { ...fog, roles: ['Actor'], score: 7 },
            ]),
            average: 7.5,
        };
        const crew = {
            ...person('Dean Cundey', [
                { ...thing, roles: ['Cinematographer'] },
                { ...halloween, roles: ['Writer', 'Cinematographer'] },
            ]),
            roles: ['Writer', 'Cinematographer'] as PersonJob[],
        };
        const deck = memberDeck(
            {
                ...report,
                people: { directors: [director], cast: [actor], crew: [crew], logAverage: 6.1 },
            },
            [],
            '#7dd3fc'
        );
        const ids = deck.map((s) => s.id);
        expect(ids.slice(ids.indexOf('taste'), ids.indexOf('taste') + 4)).toEqual([
            'taste',
            'directors',
            'cast',
            'crew',
        ]);
        const text = (id: string) => renderSlide(deck.find((s) => s.id === id)!.node);
        // Five posters for the lead, and a count for the rest.
        expect(text('directors')).toContain('John Carpenter6 films');
        expect(text('directors')).toContain('+1');
        expect(text('cast')).toContain('as MacReady');
        // Each score on its poster, their average against the log's, and who did best.
        expect(text('cast')).toContain('7.5avg');
        expect(text('cast')).toContain('1.4 above your log');
        expect(text('cast')).toContain('MacReady');
        expect(text('cast')).toContain(
            'Your log averaged 6.1 this year. Kurt Russell’s films did best with you, at 7.5.'
        );
        expect(text('directors')).not.toContain('Your log averaged');
        expect(text('crew')).toContain('Writer and Cinematographer · 2 films');
    });

    it('gives a member their film age, character and team, and turns the closing card to each', async () => {
        const report = buildMemberRetrospective(2026, 'Jacob', sources, NOW)!;
        const shelfFilm = {
            imdbID: 'tt0000777',
            title: 'Peak Film',
            year: '1987',
            poster: null,
            stills: [],
            isClubFilm: false,
        };
        const withPersona = {
            ...report,
            persona: {
                age: {
                    age: 55,
                    peakYear: 1987,
                    through: 2026,
                    films: 20,
                    span: { from: 1931, to: 2026 },
                    shelf: [{ film: shelfFilm, score: 9 }],
                    liked: [{ film: shelfFilm, score: 9 }],
                    twin: {
                        name: 'Winona Ryder',
                        age: 55,
                        profileUrl: null,
                        film: shelfFilm,
                        seen: true,
                    },
                },
                character: {
                    film: { ...shelfFilm, title: 'Where Is the Friend’s House?' },
                    name: 'Ahmad',
                    actor: 'Babek Ahmadpour',
                    quote: 'I have to go give it back.',
                    still: null,
                    focus: null,
                    chosen: true,
                },
                roster: {
                    team: 'Fassbinder Bruisers',
                    generated: 'Fassbinder Bruisers',
                    custom: false,
                    naming: {
                        director: 'Rainer Werner Fassbinder',
                        surname: 'Fassbinder',
                        mascot: 'Bruisers',
                    },
                    picks: [
                        {
                            year: 2024,
                            number: 41,
                            screened: true,
                            character: {
                                film: { ...shelfFilm, title: 'Cure' },
                                name: 'Kenichi Takabe',
                                actor: null,
                                quote: null,
                                still: null,
                                focus: null,
                                chosen: false,
                            },
                            score: 9,
                        },
                        {
                            year: 2025,
                            number: 58,
                            screened: true,
                            character: {
                                film: { ...shelfFilm, title: 'The Trial' },
                                name: 'Josef K.',
                                actor: null,
                                quote: null,
                                still: null,
                                focus: null,
                                chosen: false,
                            },
                            score: 8,
                        },
                        {
                            year: 2026,
                            number: 78,
                            screened: false,
                            character: {
                                film: { ...shelfFilm, title: 'Where Is the Friend’s House?' },
                                name: 'Ahmad',
                                actor: null,
                                quote: null,
                                still: null,
                                focus: null,
                                chosen: true,
                            },
                            score: null,
                        },
                    ],
                    coach: null,
                },
            },
        };
        const deck = memberDeck(withPersona, [], '#7dd3fc');
        const ids = deck.map((s) => s.id);
        expect(ids.slice(ids.indexOf('shelf'), ids.indexOf('closing') + 1)).toEqual([
            'shelf',
            'age',
            'character',
            'roster',
            'closing',
        ]);
        expect(renderSlide(deck.find((s) => s.id === 'age')!.node)).toContain('1987');
        expect(renderSlide(deck.find((s) => s.id === 'age')!.node)).toContain('Winona Ryder');
        const sheet = renderSlide(deck.find((s) => s.id === 'character')!.node);
        expect(sheet).toContain('played by Babek Ahmadpour');
        expect(sheet).toContain('“I have to go give it back.”');
        const team = renderSlide(deck.find((s) => s.id === 'roster')!.node);
        expect(team).toContain('Fassbinder Bruisers');
        expect(team).toContain('Josef K.');
        expect(team).toContain('8 pts');
        expect(team).not.toContain('Rookie');
        expect(team).toContain('pre-season');
        expect(team).toContain('#58');
        expect(team).toContain('drafted 2024');
        expect(team).not.toContain('Season outlook');
        expect(team).not.toContain('The name');

        // How the team was made, on asking, and back.
        const roster = within(
            render(<MemoryRouter>{deck.find((s) => s.id === 'roster')!.node}</MemoryRouter>)
                .container
        );
        fireEvent.click(roster.getByRole('button', { name: 'How this team was picked' }));
        await waitFor(() => expect(roster.getByText('The name')).toBeInTheDocument());
        const how = roster.getByText('The name').closest('[data-deck-explore]')!;
        expect(how).toHaveTextContent('director, Rainer Werner Fassbinder');
        expect(how).toHaveTextContent('a nickname that’s yours alone, the Bruisers');
        expect(how).toHaveTextContent('as Where Is the Friend’s House? was in 2026');
        expect(how).toHaveTextContent('A film not screened yet takes the next number');
        expect(how).toHaveTextContent('and pre-season until you have');
        fireEvent.click(roster.getByRole('button', { name: 'Back to the team' }));
        await waitFor(() => expect(roster.queryByText('The name')).toBeNull());
        expect(roster.getByText('Josef K.')).toBeInTheDocument();

        const closing = render(
            <MemoryRouter>{deck.find((s) => s.id === 'closing')!.node}</MemoryRouter>
        );
        const faces = within(closing.getByRole('tablist'));
        expect(faces.getAllByRole('tab').map((t) => t.textContent)).toEqual([
            'Poster',
            'Film age',
            'Character',
            'Team',
        ]);
        fireEvent.click(faces.getByRole('tab', { name: 'Film age' }));
        await waitFor(() =>
            expect(closing.getByRole('figure')).toHaveTextContent('As old as Winona Ryder')
        );
        fireEvent.click(faces.getByRole('tab', { name: 'Character' }));
        expect(faces.getByRole('tab', { name: 'Character' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
        fireEvent.click(faces.getByRole('tab', { name: 'Team' }));
        const card = closing.getByRole('figure');
        // Once the last face's middle has faded out.
        await waitFor(() => expect(card).toHaveTextContent('Fassbinder Bruisers'));
        expect(card).toHaveTextContent('Est. 2024 · 3 drafted');
        expect(card).toHaveTextContent('#58Josef K.');
    });

    it('shows no faces to switch between when there is only the one-sheet', () => {
        const report = buildMemberRetrospective(2026, 'Jacob', sources, NOW)!;
        const deck = memberDeck(
            { ...report, persona: { age: null, character: null, roster: null } },
            [],
            '#7dd3fc'
        );
        expect(deck.map((s) => s.id)).not.toContain('age');
        expect(deck.map((s) => s.id)).not.toContain('character');
        expect(deck.map((s) => s.id)).not.toContain('roster');
        const closing = render(
            <MemoryRouter>{deck.find((s) => s.id === 'closing')!.node}</MemoryRouter>
        );
        expect(closing.queryByRole('tablist')).toBeNull();
    });

    // it('sends a member off as the club does', () => {
    //     const report = buildMemberRetrospective(2026, 'Jacob', sources, NOW)!;
    //     const sendoff = (r: typeof report, following: number | null) =>
    //         renderSlide(memberDeck(r, [], '#7dd3fc', following).at(-1)!.node);
    //     expect(sendoff({ ...report, inProgress: true }, null)).toContain('See you in 2027');
    //     const past = sendoff({ ...report, inProgress: false }, 2027);
    //     expect(past).toContain('That was 2026');
    //     expect(past).toContain('On to 2027');
    //     expect(sendoff({ ...report, inProgress: false }, null)).not.toContain('On to');
    // });

    it('gives a member their own standout, set against their other years', () => {
        // Three years of three films each; Jacob scored 2024 highest of his.
        const yearOf = (year: number, jacob: number) =>
            [1, 2, 3].map((i) =>
                makeFilm({
                    imdbID: `tt${year}00${i}`,
                    title: `${year} film ${i}`,
                    movieClubInfo: makeClubInfo({
                        watchDate: `${i}/1/${year}`,
                        clubRatings: four(6, 6, jacob, 6),
                    }),
                })
            );
        const report = buildMemberRetrospective(
            2024,
            'Jacob',
            {
                ...sources,
                films: [...yearOf(2023, 5), ...yearOf(2024, 8), ...yearOf(2025, 6.5)],
                watched: {},
            },
            NOW
        )!;
        const deck = memberDeck(report, [], '#7dd3fc');
        const standout = renderSlide(deck.find((s) => s.id === 'standout')!.node);
        expect(standout).toContain('What set your 2024 apart');
        expect(standout).toContain('Your most generous year');
        expect(standout).toContain('The next highest was 6.5, in 2025.');

        // Each year's column opens the films behind it, and closes again.
        const { container } = render(
            <MemoryRouter>{deck.find((s) => s.id === 'standout')!.node}</MemoryRouter>
        );
        expect(container.textContent).toContain('Tap a year to see its films.');
        const column = within(container).getByRole('button', { name: /^2023:/ });
        fireEvent.click(column);
        expect(column.getAttribute('aria-pressed')).toBe('true');
        expect(container.textContent).toContain('2023 · 3 films');
        expect(container.textContent).toContain('2023 film 1');
        expect(container.textContent).toContain('You 5');
        fireEvent.click(column);
        expect(container.textContent).toContain('Tap a year to see its films.');
    });

    it('places a member’s favourite among all their scores, and sets one film against IMDb', () => {
        // Jacob's 2024: 8, 6, 4, 6 on films IMDb gives 7, 7, 8, 7.
        const yearOf = (year: number, jacob: number[], imdb?: string[]) =>
            jacob.map((score, i) =>
                makeFilm({
                    imdbID: `tt${year}00${i}`,
                    title: `${year} film ${i}`,
                    imdbRating: imdb?.[i],
                    movieClubInfo: makeClubInfo({
                        watchDate: `${i + 1}/1/${year}`,
                        clubRatings: four(6, 6, score, 6),
                    }),
                })
            );
        const report = buildMemberRetrospective(
            2024,
            'Jacob',
            {
                ...sources,
                films: [
                    ...yearOf(2023, [5, 5, 5]),
                    ...yearOf(2024, [8, 6, 4, 6], ['7.0', '7.0', '8.0', '7.0']),
                    ...yearOf(2025, [6, 6, 6]),
                ],
                watched: {},
            },
            NOW
        )!;
        const deck = memberDeck(report, [], '#7dd3fc');
        const ids = deck.map((s) => s.id);
        expect(ids.indexOf('world')).toBe(ids.indexOf('breakaway') + 1);

        expect(renderSlide(deck.find((s) => s.id === 'favourites')!.node)).toContain(
            'Your highest of the 10 scores you’ve given the club.'
        );
        // The 8 is his breakaway, so the IMDb rabble get the 4.
        const world = renderSlide(deck.find((s) => s.id === 'world')!.node);
        expect(world).toContain('2024 film 2');
        expect(world).toContain('The IMDb rabble liked it more than you did.');
        expect(world).toContain('You gave it 4. IMDb’s voters give it 8 out of 10, which is 7.2');
    });

    it('names the country and the film for a member’s best score from it', () => {
        // Jacob averages 6 every year, as far from the room in 2024 as in
        // 2025; his best French film was 2024's.
        const yearOf = (year: number, [us1, us2, french]: number[]) =>
            [
                ['United States', us1, 'An American'],
                ['United States', us2, 'Another American'],
                ['France', french, 'Le Film'],
            ].map(([country, score, title], i) =>
                makeFilm({
                    imdbID: `tt${year}00${i}`,
                    title: `${title} (${year})`,
                    country: country as string,
                    movieClubInfo: makeClubInfo({
                        selector: 'Andy',
                        watchDate: `${i + 1}/1/${year}`,
                        clubRatings: four(6, 6, score as number, 6),
                    }),
                })
            );
        const report = buildMemberRetrospective(
            2024,
            'Jacob',
            {
                ...sources,
                films: [
                    ...yearOf(2023, [6, 6, 6]),
                    ...yearOf(2024, [5, 5, 8]),
                    ...yearOf(2025, [7, 4, 7]),
                ],
                watched: {},
            },
            NOW
        )!;
        const slide = memberDeck(report, [], '#7dd3fc').find((s) => s.id === 'standout')!;
        const text = renderSlide(slide.node);
        expect(text).toContain('Your highest score ever for a French film');
        expect(text).toContain('your score for Le Film (2024)');
        expect(text).toContain('The next highest was 7.0, in 2025.');
    });

    it('tells a member’s match or first without claiming a record', () => {
        const one = (id: string, date: string, jacob: number, country = 'United States') =>
            makeFilm({
                imdbID: id,
                title: `Film ${id}`,
                country,
                language: 'English',
                year: '1985',
                genre: 'Drama',
                movieClubInfo: makeClubInfo({
                    selector: 'Andy',
                    watchDate: date,
                    clubRatings: four(6, 6, jacob, 6),
                }),
            });
        const slideFor = (year: number, films: ReturnType<typeof one>[]) => {
            const report = buildMemberRetrospective(
                year,
                'Jacob',
                { ...sources, films, watched: {} },
                NOW
            )!;
            const deck = memberDeck(report, [], '#7dd3fc');
            return renderSlide(deck.find((s) => s.id === 'standout')!.node);
        };

        const matched = slideFor(2024, [one('tt1', '1/1/2023', 7), one('tt2', '1/1/2024', 7)]);
        expect(matched).toContain('Your highest score ever for an American film');
        expect(matched).toContain('Matched in 2023.');
        expect(matched).not.toContain('The next highest');

        const first = slideFor(2024, [
            one('tt1', '1/1/2023', 7),
            one('tt2', '1/1/2024', 5),
            one('tt3', '2/1/2024', 6, 'Japan'),
        ]);
        expect(first).toContain('Your first Japanese film');
        expect(first).toContain('your score for Film tt3');
        expect(first).not.toContain('by year');
    });

    it('stars the chart and footnotes a year left out for one pick', () => {
        const picksOf = (year: number, room: number, n: number) =>
            Array.from({ length: n }, (_, i) =>
                makeFilm({
                    imdbID: `tt${year}00${i}`,
                    title: `${year} pick ${i}`,
                    movieClubInfo: makeClubInfo({
                        selector: 'Jacob',
                        watchDate: `${i + 1}/1/${year}`,
                        clubRatings: four(room, room, 6, room),
                    }),
                })
            );
        const films = [
            ...picksOf(2023, 5, 2),
            ...picksOf(2024, 8, 2),
            ...picksOf(2025, 6, 2),
            ...picksOf(2026, 9, 1),
        ];
        const report = buildMemberRetrospective(
            2024,
            'Jacob',
            { ...sources, films, watched: {} },
            NOW
        )!;
        const slide = memberDeck(report, [], '#7dd3fc').find((s) => s.id === 'standout')!;
        const text = renderSlide(slide.node);
        expect(text).toContain('The year your picks went over best');
        expect(text).toContain('by year*');
        expect(text).toContain('* 2026 had only one pick, so it’s left out.');
    });

    it('saves a standout score for its own slide, after the calendar', () => {
        // Three years of three films each; 2024 scored highest.
        const yearOf = (year: number, score: number) =>
            [1, 2, 3].map((i) =>
                makeFilm({
                    imdbID: `tt${year}00${i}`,
                    title: `${year} film ${i}`,
                    movieClubInfo: makeClubInfo({
                        watchDate: `${i}/1/${year}`,
                        clubRatings: four(score, score, score, score),
                    }),
                })
            );
        const report = buildClubRetrospective(
            2024,
            { ...sources, films: [...yearOf(2023, 6), ...yearOf(2024, 7.5), ...yearOf(2025, 5)] },
            NOW
        );
        const deck = clubDeck(report);
        const ids = deck.map((s) => s.id);
        expect(ids.indexOf('standout')).toBe(ids.indexOf('calendar') + 1);
        const standout = renderSlide(deck.find((s) => s.id === 'standout')!.node);
        expect(standout).toContain('Our highest-scoring year');
        expect(standout).toContain('The next highest was 6.0, in 2023.');
        expect(renderSlide(deck.find((s) => s.id === 'count')!.node)).not.toContain(
            'average score'
        );
    });

    it('quotes a voice from the future, with the day it was written', () => {
        // 2022, before Gabe joined: Jacob's review from the night, and Gabe's years on.
        const daisies = makeFilm({
            imdbID: 'tt0000201',
            title: 'Daisies',
            movieClubInfo: makeClubInfo({
                watchDate: '3/1/22',
                clubRatings: [
                    makeRating({ user: 'jacob', score: 8, blurb: 'Written on the night.' }),
                    makeRating({
                        user: 'gabe',
                        score: 9,
                        blurb: 'Caught up with this one long after.',
                        blurbAddedAt: '2026-10-31T02:50:46Z',
                    }),
                ],
            }),
        });
        const deck = clubDeck(buildClubRetrospective(2022, { ...sources, films: [daisies] }, NOW));
        const words = renderSlide(deck.find((s) => s.id === 'words')!.node);
        expect(words).toContain('One review this year.');
        expect(words).toContain('And one from the future.');
        // US Central, as the suite runs: still the 30th there.
        expect(words).toContain('A voice from the future · October 30, 2026');
    });

    it('gives a featured film’s slide that film’s stills', () => {
        const deck = clubDeck(buildClubRetrospective(2026, sources, NOW));
        expect(deck.find((s) => s.id === 'calendar')!.stills).toContain(
            'https://example.com/a1.jpg'
        );
    });
    it('puts an award won more than once on one line, whatever its spelling', () => {
        const report = buildMemberRetrospective(
            2026,
            'Jacob',
            {
                ...sources,
                trophies: {
                    tt0000101: [makeTrophy({ recipient: 'Jacob', award: 'Togetherness Award' })],
                    tt0000102: [
                        makeTrophy({ recipient: 'Jacob', award: 'togetherness trophy' }),
                        makeTrophy({ recipient: 'Jacob', award: 'Alarm Clock' }),
                    ],
                },
            },
            NOW
        )!;
        const shelf = renderSlide(
            memberDeck(report, [], '#7dd3fc').find((s) => s.id === 'shelf')!.node
        );
        expect(shelf).toContain('Togetherness Award×2');
        // Each film named under the award.
        expect(shelf).toContain('FirstSecond');
        expect(shelf).not.toContain('togetherness trophy');
        expect(shelf).toContain('Alarm Clockfor Second');
    });

    it('heads the picks with the candy shop, not a count', () => {
        const pod = makeFilm({
            imdbID: 'tt0000105',
            title: 'A Night Out',
            popcornPod: true,
            movieClubInfo: makeClubInfo({ watchDate: '8/6/26', clubRatings: four(6, 6, 6, 6) }),
        });
        const picks = renderSlide(
            clubDeck(
                buildClubRetrospective(2026, { ...sources, films: [...sources.films, pod] }, NOW)
            ).find((s) => s.id === 'picks')!.node
        );
        expect(picks).toContain('What we picked at the candy shop');
        expect(picks).not.toContain('between us');
        expect(picks).not.toMatch(/popcorn pod/i);
    });

    it('quotes a featured review’s hand-picked line while the review still says it', () => {
        const saved = [...FEATURED_CLUB_REVIEWS];
        const words = () =>
            renderSlide(
                clubDeck(buildClubRetrospective(2026, sources, NOW)).find((s) => s.id === 'words')!
                    .node
            );
        try {
            FEATURED_CLUB_REVIEWS.splice(0, Infinity, {
                id: 'log-Gabe-tt0000900',
                excerpt: 'liked  well enough',
            });
            expect(words()).toContain('“liked well enough”');
            // Edited away since: the review's own opening instead.
            FEATURED_CLUB_REVIEWS.splice(0, Infinity, {
                id: 'log-Gabe-tt0000900',
                excerpt: 'loved every minute',
            });
            expect(words()).toContain('“Logged and liked well enough.”');
        } finally {
            FEATURED_CLUB_REVIEWS.splice(0, Infinity, ...saved);
        }
    });
});
