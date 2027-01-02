import { fireEvent, render, screen, within } from '@testing-library/react';

/** The filter's folded line, which opens onto the chips. */
const openStreaming = () => fireEvent.click(screen.getByRole('button', { name: /streaming on/i }));
import WatchedRail from './WatchedRail';
import { NO_WATCHED_FILTER, type ResolvedWatchedEntry } from '../../utils/watchedUtils';

const entry = (imdbID: string, services: string[], free = false): ResolvedWatchedEntry => ({
    imdbID,
    watchDate: '2026-08-09',
    score: null,
    scoreQualifier: null,
    blurb: null,
    updatedAt: '2026-08-09T00:00:00Z',
    title: imdbID,
    year: '1970',
    runtime: null,
    poster: null,
    resolvedTrailerKey: null,
    streamOptions: [],
    streamFacts: { services, free },
    details: null,
    backdropImages: [],
});

const entries = [
    entry('tt0000001', ['Tubi', 'Max'], true),
    entry('tt0000002', ['Max']),
    entry('tt0000003', []),
];

describe('WatchedRail streaming filter', () => {
    it('offers Free and each service the log streams on, counting the whole log', async () => {
        render(
            <WatchedRail
                entries={entries}
                months={[]}
                activeMonth={null}
                onJump={() => {}}
                filter={NO_WATCHED_FILTER}
                onFilterChange={() => {}}
                closetCount={null}
            />
        );
        // Folded to one line until opened, naming how many services there are.
        const toggle = screen.getByRole('button', { name: /streaming on/i });
        expect(toggle).toHaveTextContent('2 services');
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('group', { name: 'Filter by streaming service' })).toBeNull();
        openStreaming();
        const group = await screen.findByRole('group', { name: 'Filter by streaming service' });
        expect(
            within(group)
                .getAllByRole('button')
                .map((b) => b.textContent)
        ).toEqual(['Free1', 'Tubi1', 'Max2']);
    });

    it('adds and removes a service from the filter, keeping the others', async () => {
        const onFilterChange = jest.fn();
        render(
            <WatchedRail
                entries={entries}
                months={[]}
                activeMonth={null}
                onJump={() => {}}
                filter={{ ...NO_WATCHED_FILTER, streaming: ['Free'] }}
                onFilterChange={onFilterChange}
                closetCount={null}
            />
        );
        // The folded line names what is chosen, so a filter never hides.
        expect(screen.getByRole('button', { name: /streaming on/i })).toHaveTextContent('Free');
        openStreaming();
        fireEvent.click(await screen.findByRole('button', { name: /^Max/ }));
        expect(onFilterChange).toHaveBeenLastCalledWith({
            ...NO_WATCHED_FILTER,
            streaming: ['Free', 'Max'],
        });
        expect(screen.getByRole('button', { name: /^Free/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        fireEvent.click(screen.getByRole('button', { name: /^Free/ }));
        expect(onFilterChange).toHaveBeenLastCalledWith({ ...NO_WATCHED_FILTER, streaming: [] });
    });

    it('has no streaming card when nothing in the log streams', () => {
        render(
            <WatchedRail
                entries={[entry('tt0000003', [])]}
                months={[]}
                activeMonth={null}
                onJump={() => {}}
                filter={NO_WATCHED_FILTER}
                onFilterChange={() => {}}
                closetCount={null}
            />
        );
        expect(screen.queryByRole('button', { name: /streaming on/i })).toBeNull();
    });
});
