import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ScreeningsPage from './ScreeningsPage';
import { resetScreenings } from '../api/screenings';
import { resetWatchedLogs } from '../hooks/useWatchedLog';
import { filmData } from '../types/film';
import { listFilmSummaries } from '../types/list';
import type { ScreeningsFile } from '../types/screenings';

const film = filmData[0];
/** Somebody's film, but never the club's. */
const offDocket = Object.keys(listFilmSummaries).find(
    (id) => !filmData.some(({ imdbID }) => imdbID === id)
)!;
const FILE: ScreeningsFile = {
    venues: {
        vidiots: {
            name: 'Vidiots',
            city: 'los-angeles',
            url: 'https://v',
            address: '1 Main St, Town',
            source: 'calendar',
        },
        aero: {
            name: 'Aero',
            city: 'los-angeles',
            url: 'https://aero',
            address: '2 Main St, Town',
            source: 'calendar',
        },
        trylon: {
            name: 'Trylon',
            city: 'twin-cities',
            url: 'https://t',
            address: '1 Main St, Town',
            source: 'manual',
        },
    },
    screenings: [
        {
            imdbID: film.imdbID,
            venue: 'vidiots',
            start: '2099-01-17T19:00:00-08:00',
            url: 'https://tickets',
        },
        {
            imdbID: offDocket,
            venue: 'vidiots',
            start: '2099-01-18T18:00:00-08:00',
            url: 'https://a',
        },
        { imdbID: offDocket, venue: 'aero', start: '2099-01-19T20:00:00-08:00', url: 'https://b' },
    ],
};

const body = (url: string) => {
    if (url.includes('screenings.json')) return FILE;
    return url.includes('watched/joey') ? [{ imdbID: offDocket, watchDate: '2026-12-01' }] : [];
};

const serve = (ok: boolean) => {
    global.fetch = jest.fn((url: RequestInfo | URL) =>
        Promise.resolve({
            ok,
            status: ok ? 200 : 500,
            json: () => Promise.resolve(body(String(url))),
        } as Response)
    );
};

const renderPage = () =>
    render(
        <MemoryRouter>
            <ScreeningsPage />
        </MemoryRouter>
    );

beforeEach(() => {
    localStorage.clear();
    resetScreenings();
    resetWatchedLogs();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('lists a club film with its tickets, and remembers the chosen city', async () => {
    serve(true);
    const { unmount } = renderPage();
    const club = within(await screen.findByRole('region', { name: 'Club selections' }));
    expect(club.getByRole('link', { name: film.title })).toHaveAttribute(
        'href',
        `/films/${film.imdbID}`
    );
    expect(club.getByRole('link', { name: '7:00 pm' })).toHaveAttribute('href', 'https://tickets');

    expect(club.getByRole('link', { name: 'Map to Vidiots, 1 Main St, Town' })).toHaveAttribute(
        'href',
        'https://www.google.com/maps/search/?api=1&query=Vidiots%2C%201%20Main%20St%2C%20Town'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Twin Cities' }));
    // It fades out first.
    await waitFor(() => expect(screen.queryByRole('link', { name: film.title })).toBeNull());
    expect(screen.getByText(/No club selections are scheduled in Twin Cities/)).toBeVisible();
    // The theaters kept by hand are pointed to, since ours may be missing some.
    expect(screen.getByText(/Also check/)).toContainElement(
        screen.getByRole('link', { name: 'Trylon' })
    );

    unmount();
    renderPage();
    expect(await screen.findByRole('button', { name: 'Twin Cities' })).toHaveAttribute(
        'aria-pressed',
        'true'
    );
});

it("links a logged film to its entry on the club's log, and opens its other theaters", async () => {
    serve(true);
    renderPage();
    const card = within(await screen.findByRole('region', { name: 'Off the docket' }));
    expect(await card.findByRole('link', { name: 'Joey' })).toHaveAttribute(
        'href',
        `/log#log-Joey-${offDocket}`
    );
    expect(card.queryByRole('link', { name: 'Aero' })).toBeNull();
    fireEvent.click(card.getByRole('button', { name: '1 more theater' }));
    expect(card.getByRole('link', { name: 'Aero' })).toBeVisible();
});

it('says so when the file cannot be loaded', async () => {
    serve(false);
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Couldn.t load the screenings/);
});
