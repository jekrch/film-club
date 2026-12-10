import { fireEvent, render, screen } from '@testing-library/react';

import ClosetPicksStrip from './ClosetPicksStrip';
import type { ClosetPicksFile } from '../../types/closetPicks';

const file: ClosetPicksFile = {
    source: {},
    films: {
        tt0000001: {
            cpId: '150',
            visits: [{ id: '419' }, { id: '1008', via: 'Essential Fellini' }],
        },
        tt0000002: null,
    },
    visits: {
        '419': { guests: 'Joanna Hogg', date: '2018-02-27', youtube: 'd1BCAKfsoDk' },
        '1008': { guests: 'Isaac Mizrahi', date: '2026-09-09', vimeo: '1228166179' },
    },
};

jest.mock('../../utils/closetPicks', () => ({
    ...jest.requireActual('../../utils/closetPicks'),
    loadClosetPicks: () => Promise.resolve(file),
}));

describe('ClosetPicksStrip', () => {
    it('shows each visit that took the film, naming a box set when that is how', async () => {
        render(<ClosetPicksStrip imdbId="tt0000001" title="8½" />);

        expect(await screen.findByText('Joanna Hogg')).toBeInTheDocument();
        expect(
            screen.getByText('Taken off the shelf in 2 visits · 1 only in a box set')
        ).toBeInTheDocument();
        // Called out on the card that took it in a set, and on that card alone.
        expect(screen.getAllByText('Box set only')).toHaveLength(1);
        expect(screen.getByText('Essential Fellini')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'closet-picks.com' })).toHaveAttribute(
            'href',
            'https://closet-picks.com/films/150/'
        );
    });

    it('plays a YouTube visit in place', async () => {
        render(<ClosetPicksStrip imdbId="tt0000001" title="8½" />);

        fireEvent.click(
            await screen.findByRole('button', { name: 'Watch Joanna Hogg’s Closet Picks' })
        );

        expect(screen.getByTitle('Joanna Hogg’s Closet Picks')).toHaveAttribute(
            'src',
            'https://www.youtube-nocookie.com/embed/d1BCAKfsoDk?autoplay=1'
        );
    });

    it('sends a Vimeo-only visit out to Vimeo', async () => {
        render(<ClosetPicksStrip imdbId="tt0000001" title="8½" />);

        expect(
            await screen.findByRole('link', {
                name: 'Watch Isaac Mizrahi’s Closet Picks, who took it only in the box set Essential Fellini (opens in a new tab)',
            })
        ).toHaveAttribute('href', 'https://vimeo.com/1228166179');
    });

    it('draws nothing for a film no guest has taken', async () => {
        const { container } = render(<ClosetPicksStrip imdbId="tt0000002" title="Hellraiser" />);

        // Let the load settle before asserting the absence.
        await Promise.resolve();
        await Promise.resolve();
        expect(container).toBeEmptyDOMElement();
    });
});
