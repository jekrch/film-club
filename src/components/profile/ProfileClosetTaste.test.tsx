import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ProfileClosetTaste from './ProfileClosetTaste';
import type { ClosetPicksFile } from '../../types/closetPicks';
import type { WatchedEntry } from '../../types/watched';
import { serveWatchedLogs } from '../../test-utils/watchedFetch';

const file: ClosetPicksFile = {
    source: {},
    films: {
        tt1000001: { cpId: '1', visits: [{ id: '10' }] },
        tt1000002: { cpId: '2', visits: [{ id: '10' }, { id: '20' }] },
        tt2000001: { cpId: '3', visits: [{ id: '10', via: 'A Box Set' }, { id: '20' }] },
    },
    visits: {
        '10': { guests: 'Joanna Hogg', date: '2018-02-27', youtube: 'd1BCAKfsoDk' },
        '20': { guests: 'Isaac Mizrahi', date: '2026-09-09', vimeo: '1228166179' },
    },
};

jest.mock('../../utils/closetPicks', () => ({
    ...jest.requireActual('../../utils/closetPicks'),
    loadClosetPicks: () => Promise.resolve(file),
}));

jest.mock('../../types/film', () => ({
    filmData: [
        {
            imdbID: 'tt1000001',
            title: 'Club Film One',
            poster: 'https://example.com/one.jpg',
            movieClubInfo: { clubRatings: [{ user: 'andy', score: 8, blurb: null }] },
        },
        {
            imdbID: 'tt1000002',
            title: 'Club Film Two',
            poster: 'https://example.com/two.jpg',
            movieClubInfo: { clubRatings: [{ user: 'andy', score: 7, blurb: null }] },
        },
    ],
}));

jest.mock('../../types/list', () => ({
    filmLists: [],
    listFilmSummaries: {
        tt2000001: { imdbID: 'tt2000001', title: 'A Logged Film', year: '1985' },
    },
}));

const LOGS: Record<string, WatchedEntry[]> = {
    Andy: [
        {
            imdbID: 'tt2000001',
            watchDate: '2026-08-09',
            score: 9,
            scoreQualifier: null,
            blurb: null,
            updatedAt: '2026-08-09T21:14:02Z',
        },
    ],
};

beforeEach(() => {
    serveWatchedLogs(LOGS);
});

const renderFor = (memberName: string) =>
    render(
        <MemoryRouter>
            <ProfileClosetTaste memberName={memberName} />
        </MemoryRouter>
    );

describe('ProfileClosetTaste', () => {
    it('lists guests by films in common, counting the watch log', async () => {
        renderFor('Andy');

        expect(await screen.findByText('Joanna Hogg')).toBeInTheDocument();
        const guests = screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent);
        // Hogg took all three (one in a set); Mizrahi took the logged film and one club film.
        expect(guests).toEqual(['Joanna Hogg', 'Isaac Mizrahi']);
        expect(
            screen.getByText(
                (_, el) =>
                    el?.tagName === 'P' && el.textContent === '3 picks in common · 1 in a box set'
            )
        ).toBeInTheDocument();
    });

    it('can leave box sets out', async () => {
        renderFor('Andy');

        fireEvent.click(await screen.findByRole('switch', { name: 'Count box sets' }));

        // Hogg loses the logged film they took in a set; Mizrahi, level on
        // picks, shares the member's higher scores.
        const guests = screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent);
        expect(guests).toEqual(['Isaac Mizrahi', 'Joanna Hogg']);
        // Hogg's tile: dated in its head, two picks left in common.
        const hogg = screen.getByRole('heading', { level: 5, name: 'Joanna Hogg' }).closest('li')!;
        expect(within(hogg).getByText('Feb 2018')).toBeInTheDocument();
        expect(
            within(hogg).getByText(
                (_, el) => el?.tagName === 'P' && el.textContent === '2 picks in common'
            )
        ).toBeInTheDocument();
    });

    it('links club films to their page and logged films to the log row', async () => {
        renderFor('Andy');

        const club = await screen.findAllByRole('link', {
            name: /^Club Film One: Andy gave it 8$/,
        });
        expect(club[0]).toHaveAttribute('href', '/films/tt1000001');
        expect(
            screen.getByRole('link', {
                name: 'A Logged Film: Andy gave it 9; taken in the box set A Box Set',
            })
        ).toHaveAttribute('href', '/watched/Andy#log-tt2000001');
    });

    it('plays a YouTube visit in place and sends a Vimeo one out', async () => {
        renderFor('Andy');

        fireEvent.click(
            await screen.findByRole('button', { name: 'Watch Joanna Hogg’s Closet Picks' })
        );
        expect(screen.getByTitle('Joanna Hogg’s Closet Picks')).toHaveAttribute(
            'src',
            'https://www.youtube-nocookie.com/embed/d1BCAKfsoDk?autoplay=1'
        );
        expect(
            screen.getByRole('link', {
                name: 'Watch Isaac Mizrahi’s Closet Picks (opens in a new tab)',
            })
        ).toHaveAttribute('href', 'https://vimeo.com/1228166179');
    });

    it('renders nothing for a member with no guest sharing two favorites', async () => {
        const fetch = serveWatchedLogs({});
        const { container } = renderFor('Gabe');
        await waitFor(() => expect(fetch).toHaveBeenCalled());
        expect(container).toBeEmptyDOMElement();
    });
});
