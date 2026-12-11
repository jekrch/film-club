import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import ClosetCrossoverCard from './ClosetCrossoverCard';
import type { ClosetPicksFile } from '../../types/closetPicks';
import type { Film } from '../../types/film';

const film = (imdbID: string, title: string): Film =>
    ({ imdbID, title, year: '1960', poster: 'N/A' }) as Film;

const films = [film('tt1', 'Alpha'), film('tt2', 'Beta'), film('tt3', 'Gamma')];

const file: ClosetPicksFile = {
    source: {},
    films: {
        tt1: { cpId: '1', visits: [{ id: '10' }, { id: '20' }] },
        tt2: { cpId: '2', visits: [{ id: '10', via: 'The Beta Box' }] },
        tt3: { cpId: '3', visits: [{ id: '10' }] },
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

const renderCard = () =>
    render(
        <MemoryRouter>
            <ClosetCrossoverCard films={films} />
        </MemoryRouter>
    );

describe('ClosetCrossoverCard', () => {
    it('lists the visits that took the most club films, with the films they took', async () => {
        renderCard();

        expect(await screen.findByText('Joanna Hogg')).toBeInTheDocument();
        expect(screen.getByText('Isaac Mizrahi')).toBeInTheDocument();
        expect(screen.getByText('took a club film', { exact: false })).toHaveTextContent(
            /^2\s*visits took a club film$/
        );
        // Hogg first: three films, one of them in a box set.
        // The first item is Hogg's row; its posters are items nested inside it.
        expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(
            /3\s*club films · 1 in a box set/
        );
        expect(
            screen.getByRole('link', { name: 'Beta (1960), in the box set The Beta Box' })
        ).toHaveAttribute('href', '/films/tt2');
    });

    it('can leave box sets out', async () => {
        renderCard();

        fireEvent.click(await screen.findByRole('switch', { name: 'Count box sets' }));

        // The visit's date heads the tile; with box sets out, Hogg keeps two.
        expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(
            /^Feb 2018\s*Joanna Hogg\s*2\s*club films$/
        );
        // Gone once its exit has faded out.
        await waitFor(() =>
            expect(
                screen.queryByRole('link', { name: 'Beta (1960), in the box set The Beta Box' })
            ).not.toBeInTheDocument()
        );
    });

    it('plays a YouTube visit in place and sends a Vimeo one out', async () => {
        renderCard();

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
});
