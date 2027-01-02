import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WallPage from './WallPage';
import { ClubAuthProvider } from '../auth/GoogleAuth';
import { ResponsesProvider } from '../contexts/ResponsesContext';
import type { WatchedEntry } from '../types/watched';
import { logsLoaded, serveWatchedLogs } from '../test-utils/watchedFetch';
import { filmData } from '../types/film';

// The bundled data is the club's real history — seventy-odd screenings — so the
// page is exercised against a fixture holding one of each kind of event instead.
// The dates are chosen to interleave: the wall's whole claim is that four
// different files come out in one order, and a fixture where each kind clumps
// would not test that at all.
jest.mock('../types/film', () => ({
    filmData: [
        {
            imdbID: 'tt1000001',
            title: 'The Screening',
            year: '1999',
            poster: 'https://example.com/screening.jpg',
            trailerKey: 'CLUBTRAILER',
            ratings: [],
            type: 'movie',
            movieClubInfo: {
                selector: 'Mark',
                watchDate: '09/01/2026',
                clubRatings: [
                    { user: 'andy', score: 8, blurb: null },
                    { user: 'gabe', score: 5, blurb: null },
                ],
                trophyNotes: 'Joey gets togetherness trophy',
            },
        },
    ],
}));

// Fetched rather than bundled, so served through `fetch`.
const LOGS: Record<string, WatchedEntry[]> = {
    Gabe: [
        {
            imdbID: 'tt1000009',
            watchDate: '2026-09-04',
            score: 7,
            scoreQualifier: null,
            blurb: 'Watched it on my own.\nTwice, actually.',
            // A link of Gabe's own, over the cached film's below: the wall
            // has to play the trailer his log plays, not the film's.
            trailerKey: 'GABETRAILER',
            updatedAt: '2026-09-04T21:14:02Z',
        },
    ],
};

let afterTestCleanup: (() => void) | null = null;

beforeEach(() => {
    serveWatchedLogs(LOGS);
});

afterEach(() => {
    afterTestCleanup?.();
    afterTestCleanup = null;
});

jest.mock('../types/list', () => ({
    // The real predicate rather than a stub: a list row's badge glyph turns on
    // it, and a mock that always said "ranked" would make that assertion pass
    // for a list this fixture deliberately marks as unranked.
    isRankedList: (list: { ranked?: boolean }) => list.ranked !== false,
    filmLists: [
        {
            id: 'jacob-therapists',
            name: 'Even Your Therapist',
            owner: 'Jacob',
            description: null,
            ranked: false,
            createdAt: '2026-08-15T23:43:02Z',
            entries: [
                { rank: 1, imdbID: 'tt1000009', description: null },
                // Nothing knows this one, so the row has no name to print for
                // it — which is the case the head line has to fold into its
                // remainder rather than drop from the list's arithmetic.
                { rank: 2, imdbID: 'tt1000042', description: null },
            ],
        },
    ],
    listFilmSummaries: {
        tt1000009: {
            imdbID: 'tt1000009',
            title: 'A Cached Film',
            year: '1985',
            poster: 'https://example.com/cached.jpg',
            trailerKey: 'CACHEDTRAILER',
        },
    },
}));

jest.mock('../types/trophy', () => ({
    trophyIndex: { films: {} },
    getBundledTrophies: () => [],
}));

const renderWall = async () => {
    render(
        <ClubAuthProvider>
            <ResponsesProvider>
                <MemoryRouter>
                    <WallPage />
                </MemoryRouter>
            </ResponsesProvider>
        </ClubAuthProvider>
    );
    await logsLoaded();
};

/**
 * The boxes, in the order the wall drew them. Scoped to the `article` each box
 * is rather than to list items, since a box that has folded a night's trophies
 * in carries list items of its own.
 */
const rows = () => screen.getAllByRole('article');

/**
 * jsdom lays nothing out, so every element reports a height of zero and prose
 * clamped to two lines can never say it was cut off. These make it say so, which
 * is the only thing the collapsible keys its toggle off.
 */
const stubOverflow = () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        value: 200,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        value: 40,
    });
};

afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollHeight');
    Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
});

describe('WallPage', () => {
    it('interleaves every kind of event into one column, newest first', async () => {
        await renderWall();

        // Gabe's log on the 4th outranks the screening on the 1st, which is the
        // interleaving the wall exists for. The trophy given at that screening
        // is folded into it rather than drawn as a fourth box under the same
        // poster.
        expect(rows()).toHaveLength(3);
        expect(rows()[0]).toHaveTextContent(/Gabe\s*logged\s*A Cached Film/);
        expect(rows()[1]).toHaveTextContent(/The club watched\s*The Screening/);
        expect(rows()[1]).toHaveTextContent(/Joey\s*won the\s*Togetherness trophy/);
        expect(rows()[2]).toHaveTextContent(/Jacob\s*started a list\s*Even Your Therapist/);
    });

    it('scrolls to the row a link names, past the first page, and lights it', async () => {
        const scrollIntoView = jest
            .spyOn(Element.prototype, 'scrollIntoView')
            .mockImplementation(() => {});
        afterTestCleanup = () => scrollIntoView.mockRestore();
        // Sixty newer logs put Gabe's second page down.
        const newer = Array.from({ length: 60 }, (_, index) => ({
            ...LOGS.Gabe[0],
            imdbID: `tt2${String(index).padStart(6, '0')}`,
            watchDate: '2026-10-01',
        }));
        serveWatchedLogs({ ...LOGS, Andy: newer });
        render(
            <MemoryRouter initialEntries={['/log#log-Gabe-tt1000009']}>
                <ClubAuthProvider>
                    <ResponsesProvider>
                        <WallPage />
                    </ResponsesProvider>
                </ClubAuthProvider>
            </MemoryRouter>
        );
        await logsLoaded();

        const row = document.getElementById('log-Gabe-tt1000009');
        expect(row).toHaveTextContent('A Cached Film');
        expect(row).toHaveClass('row-arrival');
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView.mock.instances[0]).toBe(row);
    });

    it('names the films at the top of a list rather than only counting them', async () => {
        await renderWall();

        // The badge carries the list's whole length; the line under the title
        // carries as much of it as the caches can name, and the balance as a
        // remainder — so a reader learns what kind of list it is without
        // opening it.
        expect(rows()[2]).toHaveTextContent('2 films');
        expect(rows()[2]).toHaveTextContent(/A Cached Film\s*\+1 more/);
    });

    it('heads each run with the month it fell in', async () => {
        await renderWall();
        expect(screen.getByRole('heading', { name: 'September 2026' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'August 2026' })).toBeInTheDocument();
    });

    it('counts the events it is showing, not the boxes it drew them in', async () => {
        await renderWall();
        // Four records, three boxes: the heading counts what happened.
        expect(screen.getByRole('heading', { name: '4 Events' })).toBeInTheDocument();
    });

    it('draws one poster for a screening and the trophies handed out at it', async () => {
        await renderWall();

        // The screening's box holds the award, and the film's poster appears in
        // it once — which is the whole point of the fold.
        const screening = within(rows()[1]);
        expect(screening.getAllByAltText('The Screening poster')).toHaveLength(1);
        expect(screening.getByText('Togetherness trophy')).toBeInTheDocument();
        // Folded in, the award drops the film the headline already names.
        expect(rows()[1].textContent).not.toMatch(/Togetherness trophy\s*on/);
    });

    it("shows the club's average on a screening and the member's own score on a log", async () => {
        await renderWall();

        const screening = within(rows()[1]);
        expect(screening.getByText('6.5')).toBeInTheDocument();
        expect(screening.getByText('Club average')).toBeInTheDocument();
        // Whose pick it was, linking to them — the one attribution a screening has.
        expect(screening.getByRole('link', { name: 'Mark' })).toHaveAttribute(
            'href',
            '/profile/Mark'
        );

        // The log's 7 is Gabe's alone and is never labelled an average.
        const log = within(rows()[0]);
        expect(log.getByText('7')).toBeInTheDocument();
        expect(log.queryByText('Club average')).not.toBeInTheDocument();
        expect(log.getByText(/Watched it on my own/)).toBeInTheDocument();
    });

    it("plays a trailer from the row, the member's own where they set one", async () => {
        await renderWall();

        // Half of what is on this wall is a film with no page here to follow the
        // title to, so the row itself has to be able to play the trailer.
        const log = within(rows()[0]);
        fireEvent.click(log.getByRole('button', { name: 'Play the A Cached Film trailer' }));
        expect(screen.getByTitle('A Cached Film trailer')).toHaveAttribute(
            'src',
            expect.stringContaining('/embed/GABETRAILER')
        );

        // A screening is about a club film, which carries only its own key.
        const screening = within(rows()[1]);
        fireEvent.click(screening.getByRole('button', { name: 'Play the The Screening trailer' }));
        expect(screen.getByTitle('The Screening trailer')).toHaveAttribute(
            'src',
            expect.stringContaining('/embed/CLUBTRAILER')
        );

        // A list is about several films and plays none of them.
        expect(
            within(rows()[2]).queryByRole('button', { name: /Play the .* trailer/ })
        ).not.toBeInTheDocument();
    });

    it("shows every member's own score on a screening, as the film cards do", async () => {
        await renderWall();

        // The card's strip of tiles — initials over the number — so the two
        // views of one screening say the same thing about how the room voted.
        // The average badge above them is the summary, not a substitute.
        const screening = within(rows()[1]);
        expect(screening.getByTitle('andy: 8/9')).toHaveTextContent('an');
        expect(screening.getByTitle('gabe: 5/9')).toHaveTextContent('5');

        // A log carries one person's private score and has no club tiles at
        // all — the divide the wall's event kinds exist to keep.
        expect(within(rows()[0]).queryByTitle(/^[a-z]+: /)).not.toBeInTheDocument();
    });

    it('renders a review as Markdown, the way the member log does', async () => {
        await renderWall();

        // Same component as Gabe's own log, so the same words get the same
        // formatting — emphasis, links, and the single-newline breaks
        // `remark-breaks` keeps — rather than raw Markdown source.
        const review = within(rows()[0]).getByText(/Watched it on my own/);
        expect(review).toHaveAttribute('data-testid', 'markdown');
        expect(review.textContent).toContain('\n');
    });

    it('links each headline back to where its record lives', async () => {
        await renderWall();

        expect(within(rows()[1]).getByRole('link', { name: 'The Screening 1999' })).toHaveAttribute(
            'href',
            '/films/tt1000001'
        );
        // A film the club never watched has no page here, so it leaves the site.
        expect(within(rows()[0]).getByRole('link', { name: 'A Cached Film 1985' })).toHaveAttribute(
            'href',
            'https://www.imdb.com/title/tt1000009/'
        );
        expect(
            within(rows()[2]).getByRole('link', { name: 'Even Your Therapist' })
        ).toHaveAttribute('href', '/lists/jacob-therapists');
    });

    it('sends the poster to the record itself, which for a log is the log', async () => {
        await renderWall();

        // Not to the film: the record this box is a view onto is Gabe's own
        // entry, and it names the row so the log opens with that film in view.
        expect(
            within(rows()[0]).getByRole('link', { name: /A Cached Film poster/ })
        ).toHaveAttribute('href', '/watched/Gabe#log-tt1000009');
        expect(
            within(rows()[1]).getByRole('link', { name: /The Screening poster/ })
        ).toHaveAttribute('href', '/films/tt1000001');
    });

    it("hangs a log off its member's own portrait, linking to them", async () => {
        await renderWall();

        // The node lives outside the row's article, in the timeline gutter, and
        // holds the only portrait of Gabe on the wall.
        const portrait = screen.getByAltText('Gabe');
        expect(portrait.closest('a')).toHaveAttribute('href', '/profile/Gabe');

        // The sentence beside it links to Gabe too, but does not repeat the face.
        expect(within(rows()[0]).queryByAltText('Gabe')).not.toBeInTheDocument();
        expect(within(rows()[0]).getByRole('link', { name: 'Gabe' })).toHaveAttribute(
            'href',
            '/profile/Gabe'
        );
    });

    it("marks a logged score as the member's own, never as a club figure", async () => {
        await renderWall();

        expect(within(rows()[0]).getByText("Gabe's")).toBeInTheDocument();
        expect(within(rows()[0]).queryByText('Club average')).not.toBeInTheDocument();
    });

    it('leaves a club screening its own icon rather than a member portrait', async () => {
        await renderWall();

        // The evening belongs to the club, not to whoever picked the film —
        // Mark is named as the selector and nowhere given the node.
        expect(screen.queryByAltText('Mark')).not.toBeInTheDocument();
        expect(within(rows()[1]).getByRole('link', { name: 'Mark' })).toBeInTheDocument();
    });

    it('expands prose the row had to cut off, and folds it back', async () => {
        stubOverflow();
        await renderWall();

        const review = within(rows()[0]).getByRole('button', { name: /Continue reading/ });
        expect(review).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(review);
        expect(within(rows()[0]).getByRole('button', { name: /Show less/ })).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        expect(within(rows()[0]).getByText(/Watched it on my own/)).toBeInTheDocument();
    });

    it('opens cut-off prose on a click anywhere in it', async () => {
        stubOverflow();
        await renderWall();
        const row = within(rows()[0]);

        fireEvent.click(row.getByText(/Watched it on my own/));
        expect(row.getByRole('button', { name: /Show less/ })).toHaveAttribute(
            'aria-expanded',
            'true'
        );

        // Open, the text is for reading: another click leaves it open.
        fireEvent.click(row.getByText(/Watched it on my own/));
        expect(row.getByRole('button', { name: /Show less/ })).toBeInTheDocument();
    });

    it('opens the details on a click anywhere on the row, but not from its controls', async () => {
        // Something for the panel to say, which the fixture otherwise leaves
        // out so the posters stay links.
        const screening = filmData[0] as { plot?: string };
        screening.plot = 'A night everybody was at.';
        afterTestCleanup = () => delete screening.plot;
        await renderWall();
        // The screening, which carries the club's record of the film.
        const row = within(rows()[1]);
        const toggle = () => row.getAllByRole('button', { name: /details for/ })[0];

        // The trailer plays, and neither the button nor the player it opens
        // touches the panel.
        fireEvent.click(row.getByRole('button', { name: 'Play the The Screening trailer' }));
        fireEvent.click(screen.getByTitle('The Screening trailer'));
        expect(toggle()).toHaveAttribute('aria-expanded', 'false');

        // The date is plain text on the row's background.
        fireEvent.click(rows()[1].querySelector('time')!);
        expect(toggle()).toHaveAttribute('aria-expanded', 'true');

        fireEvent.click(rows()[1].querySelector('time')!);
        expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    });

    it('offers no expander on prose that already fits', async () => {
        await renderWall();
        expect(screen.queryByRole('button', { name: /Continue reading/ })).not.toBeInTheDocument();
    });

    it('offers a signed-out visitor no way to log a film', async () => {
        await renderWall();
        expect(screen.queryByRole('button', { name: /Log a film/i })).not.toBeInTheDocument();
    });

    it('narrows to one kind of event, and back', async () => {
        await renderWall();

        fireEvent.click(screen.getByRole('button', { name: /Logs/ }));
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toHaveTextContent(/Gabe\s*logged/);
        expect(screen.getByRole('heading', { name: '1 Event' })).toBeInTheDocument();

        // Toggling the only chip off means everything again, not nothing.
        fireEvent.click(screen.getByRole('button', { name: /Logs/ }));
        expect(rows()).toHaveLength(3);
    });

    it('combines chips rather than replacing the selection', async () => {
        await renderWall();

        fireEvent.click(screen.getByRole('button', { name: /Logs/ }));
        fireEvent.click(screen.getByRole('button', { name: /Lists/ }));
        expect(rows()).toHaveLength(2);
    });

    describe('search', () => {
        const openSearch = () =>
            fireEvent.click(screen.getByRole('button', { name: 'Search the log' }));

        it('stays folded away until asked for', async () => {
            await renderWall();
            expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

            openSearch();
            expect(screen.getByRole('searchbox', { name: 'Search the log' })).toHaveFocus();
        });

        it('narrows to events whose films, members, or words match every term', async () => {
            await renderWall();
            openSearch();

            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'therapist' } });
            expect(rows()).toHaveLength(1);
            expect(rows()[0]).toHaveTextContent(/Even Your Therapist/);

            // Two words, two fields: Gabe's name and his review.
            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gabe twice' } });
            expect(rows()).toHaveLength(1);
            expect(rows()[0]).toHaveTextContent(/Gabe\s*logged/);

            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
            expect(screen.getByText('Nothing matches that.')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Show everything' }));
            expect(rows()).toHaveLength(3);
        });

        it('filters to what a member did', async () => {
            await renderWall();
            openSearch();

            const members = within(screen.getByRole('group', { name: 'Filter by member' }));
            fireEvent.click(members.getByRole('button', { name: 'Jacob' }));
            expect(rows()).toHaveLength(1);
            expect(rows()[0]).toHaveTextContent(/Jacob\s*started a list/);

            // Mark picked the screening, so he brings it along.
            fireEvent.click(members.getByRole('button', { name: 'Mark' }));
            expect(rows()).toHaveLength(2);
        });

        it('ranks scored rows by score, leaving out what carries none', async () => {
            await renderWall();
            openSearch();

            fireEvent.click(screen.getByRole('radio', { name: 'Highest' }));
            expect(screen.getByRole('heading', { name: 'Highest scored' })).toBeInTheDocument();
            expect(rows()).toHaveLength(2);
            expect(rows()[0]).toHaveTextContent(/Gabe\s*logged/);
            // The screening keeps the trophy handed out at it.
            expect(rows()[1]).toHaveTextContent(/Togetherness trophy/);

            fireEvent.click(screen.getByRole('radio', { name: 'Lowest' }));
            expect(rows()[0]).toHaveTextContent(/The club watched/);

            fireEvent.click(screen.getByRole('radio', { name: 'Newest' }));
            expect(rows()).toHaveLength(3);
        });

        it('keeps its settings when folded, and says so on the button', async () => {
            await renderWall();
            openSearch();
            fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'therapist' } });

            fireEvent.click(screen.getByRole('button', { name: 'Hide search' }));
            expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
            expect(rows()).toHaveLength(1);
        });
    });
});
