import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FantasyRoster } from '../../../utils/retrospectiveUtils';
import { forgetTeamNames } from '../teamNames';
import MemberRoster from './MemberRoster';

const mockAuth = {
    status: 'signed-out' as string,
    member: null as string | null,
    admin: false,
    canEditAs: (owner: string | null | undefined) =>
        !!owner && owner.toLowerCase() === mockAuth.member?.toLowerCase(),
    withToken: <T,>(call: (token: string) => Promise<T>) => call('token'),
};
jest.mock('../../../auth/GoogleAuth', () => ({ useClubAuth: () => mockAuth }));
jest.mock('../../../auth/GoogleSignInButton', () => () => <button>Sign in with Google</button>);

const mockPutProfile = jest.fn();
jest.mock('../../../api/clubApi', () => ({
    ...jest.requireActual('../../../api/clubApi'),
    putProfile: (...args: unknown[]) => mockPutProfile(...args),
}));

const pick = (year: number, number: number, name: string) => ({
    year,
    number,
    screened: true,
    score: 8,
    character: {
        film: {
            imdbID: `tt${year}`,
            title: `Film ${year}`,
            year: '1990',
            poster: null,
            stills: [],
            isClubFilm: true,
        },
        name,
        actor: null,
        quote: null,
        still: null,
        focus: null,
        chosen: false,
    },
});

const roster = (own?: string): FantasyRoster => ({
    team: own ?? 'Leigh Champs',
    generated: 'Leigh Champs',
    custom: !!own,
    naming: {
        director: 'Mike Leigh',
        surname: 'Leigh',
        mascot: 'Champs',
    },
    picks: [pick(2020, 1, 'Johnny'), pick(2021, 29, 'Monsieur Hulot'), pick(2022, 39, 'Tom')],
    coach: null,
});

const renderSlide = (r = roster()) =>
    render(
        <MemoryRouter>
            <MemberRoster member="Joey" roster={r} accent="#b76e41" />
        </MemoryRouter>
    );

const signIn = (as: string | null) => {
    mockAuth.status = as ? 'signed-in' : 'signed-out';
    mockAuth.member = as;
};

beforeEach(() => {
    mockPutProfile.mockReset();
    signIn(null);
    act(forgetTeamNames);
});

describe('MemberRoster', () => {
    it('asks someone signed out to sign in before renaming', async () => {
        renderSlide();
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        await screen.findByText('Sign in to rename Joey’s team.');
        expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
    });

    it('offers no rename to another member', () => {
        signIn('Andy');
        renderSlide();
        expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull();
    });

    it('saves a new name to the member’s profile and shows it at once', async () => {
        signIn('Joey');
        mockPutProfile.mockResolvedValue({
            member: { name: 'Joey', teamName: 'Real Criterion' },
            changed: true,
        });
        renderSlide();
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        const field = await screen.findByRole('textbox', { name: 'Team name' });
        expect(field).toHaveValue('Leigh Champs');
        fireEvent.change(field, { target: { value: '  Real   Criterion ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await screen.findByRole('status');
        expect(mockPutProfile).toHaveBeenCalledWith('token', { teamName: 'Real Criterion' });
        expect(screen.getByRole('heading')).toHaveTextContent('Real Criterion');
        expect(screen.getByRole('status')).toHaveTextContent('Live for everyone in about a minute');
    });

    it('goes back to the name it’s given, and says what that is', async () => {
        signIn('Joey');
        mockPutProfile.mockResolvedValue({ member: { name: 'Joey' }, changed: true });
        renderSlide(roster('Real Criterion'));

        fireEvent.click(screen.getByRole('button', { name: 'How this team was picked' }));
        await screen.findByText(/You named this one yourself/);
        expect(screen.getByText(/it would be Leigh Champs/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Back to the team' }));

        // Once the team is back, the explainer gone.
        await waitFor(() => expect(screen.queryByText(/You named this one yourself/)).toBeNull());
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Go back to Leigh Champs' }));
        await screen.findByRole('status');
        expect(mockPutProfile).toHaveBeenCalledWith('token', { teamName: null });
        expect(screen.getByRole('heading')).toHaveTextContent('Leigh Champs');
    });

    it('lets an admin rename a member’s team for them', async () => {
        signIn('Jacob');
        mockAuth.admin = true;
        const canEditAs = mockAuth.canEditAs;
        mockAuth.canEditAs = () => true;
        mockPutProfile.mockResolvedValue({
            member: { name: 'Joey', teamName: 'X' },
            changed: true,
        });
        renderSlide();
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        fireEvent.change(await screen.findByRole('textbox', { name: 'Team name' }), {
            target: { value: 'X' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await screen.findByRole('status');
        expect(mockPutProfile).toHaveBeenCalledWith('token', { teamName: 'X', owner: 'Joey' });
        mockAuth.admin = false;
        mockAuth.canEditAs = canEditAs;
    });

    it('cancels a rename without saving, by button or Escape', async () => {
        signIn('Joey');
        renderSlide();
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        fireEvent.change(await screen.findByRole('textbox', { name: 'Team name' }), {
            target: { value: 'Never Mind' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
        expect(screen.getByRole('heading')).toHaveTextContent('Leigh Champs');

        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        fireEvent.keyDown(await screen.findByRole('textbox', { name: 'Team name' }), {
            key: 'Escape',
        });
        await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
        expect(mockPutProfile).not.toHaveBeenCalled();
    });

    it('puts their age twin on the sideline, and says why', async () => {
        const { container } = renderSlide({
            ...roster(),
            coach: {
                name: 'Keanu Reeves',
                age: 62,
                profileUrl: 'https://image.tmdb.org/t/p/w185/keanu.jpg',
                film: { title: 'Johnny Mnemonic', year: '1995' },
                seen: true,
            },
        });
        expect(screen.getByText('Head coach')).toBeInTheDocument();
        // Their face, faded into the corner at the larger cut, as on the age slide.
        expect(
            container.querySelector('img[src="https://image.tmdb.org/t/p/w342/keanu.jpg"]')
        ).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'How this team was picked' }));
        expect(await screen.findByText(/Keanu Reeves, your age twin/)).toBeInTheDocument();
    });

    it('has no coach without an age twin', () => {
        renderSlide();
        expect(screen.queryByText('Head coach')).toBeNull();
    });

    it('shows what went wrong when the save fails', async () => {
        signIn('Joey');
        mockPutProfile.mockRejectedValue(new Error('teamName: one line only'));
        renderSlide();
        fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        fireEvent.change(await screen.findByRole('textbox', { name: 'Team name' }), {
            target: { value: 'Nope' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('one line only');
    });
});
