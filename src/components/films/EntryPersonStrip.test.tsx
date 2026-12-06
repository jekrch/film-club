import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import EntryPersonStrip from './EntryPersonStrip';
import type { EntryPerson } from '../../utils/entryDetails';

/**
 * A logged film's person opens the club's credits modal when the club has
 * something to show for them (a credit on a club film, and with it their bio),
 * and goes out to TMDb otherwise. Hume Cronyn is in the bundled club films; the
 * second name is in none of them.
 */
const people: EntryPerson[] = [
    { name: 'Hume Cronyn', role: 'Arthur Keats', profileUrl: null, tmdbId: 7668 },
    { name: 'Nobody The Club Has Seen', role: 'Extra', profileUrl: null, tmdbId: 999999999 },
];

const renderStrip = () =>
    render(
        <MemoryRouter>
            <EntryPersonStrip title="Cast" people={people} />
        </MemoryRouter>
    );

describe('EntryPersonStrip', () => {
    it('opens the credits modal for someone credited on a club film', () => {
        renderStrip();

        fireEvent.click(screen.getByRole('button', { name: "View Hume Cronyn's credits" }));

        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('links out to TMDb for someone the club has no record of', () => {
        renderStrip();

        expect(
            screen.getByRole('link', { name: 'Nobody The Club Has Seen on TMDb' })
        ).toHaveAttribute('href', 'https://www.themoviedb.org/person/999999999');
        expect(
            screen.queryByRole('button', { name: /Nobody The Club Has Seen/ })
        ).not.toBeInTheDocument();
    });
});
