import type { TeamMember } from '../types/team';
import {
    ANSWER_LIMIT,
    BIO_LIMIT,
    TITLE_LIMIT,
    buildProfilePatch,
    newInterviewRow,
    parseProfileForm,
    sameProfileForm,
    toProfileForm,
    toProfileValues,
    type ProfileFormValues,
    type ProfileValues,
} from './profileEditUtils';

const member: TeamMember = {
    name: 'Jacob',
    title: 'Projectionist',
    bio: 'Watches too much.',
    image: '/images/jacob.jpg',
    url: 'https://letterboxd.com/jacob',
    queue: 2,
    color: 'blue-300',
    interview: [{ question: 'First film?', answer: 'Jaws.' }],
};

const form = (overrides: Partial<ProfileFormValues> = {}): ProfileFormValues => ({
    ...toProfileForm(toProfileValues(member)),
    ...overrides,
});

const values = (overrides: Partial<ProfileValues> = {}): ProfileValues => ({
    ...toProfileValues(member),
    ...overrides,
});

describe('toProfileValues', () => {
    it('keeps only what a member may edit', () => {
        expect(toProfileValues(member)).toEqual({
            title: 'Projectionist',
            bio: 'Watches too much.',
            url: 'https://letterboxd.com/jacob',
            image: '/images/jacob.jpg',
            interview: [{ question: 'First film?', answer: 'Jaws.' }],
            backdropMode: 'top-rated',
            backdropFilms: [],
            teamName: null,
        });
    });

    it('reads an absent link, image, or interview as unset', () => {
        expect(toProfileValues({ name: 'Andy', title: '', bio: '', image: '' })).toEqual({
            title: '',
            bio: '',
            url: null,
            image: null,
            interview: [],
            backdropMode: 'top-rated',
            backdropFilms: [],
            teamName: null,
        });
    });

    it('reads an absent banner choice as the top-rated collage', () => {
        const picked = toProfileValues({
            ...member,
            backdropMode: 'selected',
            backdropFilms: ['tt0110912'],
        });
        expect(picked.backdropMode).toBe('selected');
        expect(picked.backdropFilms).toEqual(['tt0110912']);
    });
});

describe('toProfileForm', () => {
    it('gives every interview row a key of its own', () => {
        const seeded = toProfileForm(
            values({
                interview: [
                    { question: 'A?', answer: 'Yes.' },
                    { question: 'B?', answer: 'No.' },
                ],
            })
        );
        const [first, second] = seeded.interview;
        expect(first.id).not.toEqual(second.id);
        expect(first.question).toBe('A?');
    });
});

describe('parseProfileForm', () => {
    it('trims what it stores', () => {
        const parsed = parseProfileForm(form({ title: '  Projectionist  ', bio: '  Hi.  ' }));
        expect(parsed).toEqual({
            values: expect.objectContaining({ title: 'Projectionist', bio: 'Hi.' }),
        });
    });

    it('keeps a site image path', () => {
        // Every member's picture is stored this way; the field has to accept
        // the value it was seeded with.
        const parsed = parseProfileForm(form({ image: '/images/jacob.jpg' }));
        expect(parsed).toEqual({ values: expect.objectContaining({ image: '/images/jacob.jpg' }) });
    });

    it('accepts an https picture from anywhere', () => {
        const parsed = parseProfileForm(form({ image: 'https://example.com/me.jpg' }));
        expect(parsed).toEqual({
            values: expect.objectContaining({ image: 'https://example.com/me.jpg' }),
        });
    });

    it('rejects a link that is only a site path', () => {
        // The exception is the picture's alone: a profile link points off-site.
        const parsed = parseProfileForm(form({ url: '/images/jacob.jpg' }));
        expect(parsed).toHaveProperty('error');
    });

    it('reads a cleared link or picture as unset', () => {
        const parsed = parseProfileForm(form({ url: '  ', image: '' }));
        expect(parsed).toEqual({ values: expect.objectContaining({ url: null, image: null }) });
    });

    it('drops an interview row left blank on both sides', () => {
        const parsed = parseProfileForm(
            form({ interview: [newInterviewRow('First film?', 'Jaws.'), newInterviewRow()] })
        );
        expect(parsed).toEqual({
            values: expect.objectContaining({
                interview: [{ question: 'First film?', answer: 'Jaws.' }],
            }),
        });
    });

    it('refuses a half-filled row rather than dropping the half', () => {
        expect(parseProfileForm(form({ interview: [newInterviewRow('First film?', '')] }))).toEqual(
            {
                error: expect.stringContaining('First film?'),
            }
        );
        expect(
            parseProfileForm(form({ interview: [newInterviewRow('', 'Jaws.')] }))
        ).toHaveProperty('error');
    });

    it('catches an over-long field before the round trip', () => {
        expect(parseProfileForm(form({ title: 'x'.repeat(TITLE_LIMIT + 1) }))).toHaveProperty(
            'error'
        );
        expect(parseProfileForm(form({ bio: 'x'.repeat(BIO_LIMIT + 1) }))).toHaveProperty('error');
        expect(
            parseProfileForm(
                form({ interview: [newInterviewRow('Q', 'x'.repeat(ANSWER_LIMIT + 1))] })
            )
        ).toHaveProperty('error');
    });
});

describe('buildProfilePatch', () => {
    it('carries only what changed', () => {
        expect(buildProfilePatch(values({ bio: 'Watches more.' }), values())).toEqual({
            bio: 'Watches more.',
        });
    });

    it('is empty when nothing changed', () => {
        // The worker rejects a patch with no recognized field, so the editor has
        // to notice this itself rather than send it.
        expect(buildProfilePatch(values(), values())).toEqual({});
    });

    it('sends the whole interview when any part of it moved', () => {
        const reordered = values({
            interview: [
                { question: 'Second?', answer: 'Jaws 2.' },
                { question: 'First film?', answer: 'Jaws.' },
            ],
        });
        expect(buildProfilePatch(reordered, values()).interview).toHaveLength(2);
    });

    it('leaves the interview out when only its wording of another field changed', () => {
        expect(buildProfilePatch(values({ title: 'Usher' }), values())).toEqual({ title: 'Usher' });
    });

    it('sends null to clear a link', () => {
        // Distinct from "unchanged": the worker removes the key on null, and an
        // absent key would leave the old link in place.
        expect(buildProfilePatch(values({ url: null }), values())).toEqual({ url: null });
    });
});

describe('sameProfileForm', () => {
    it('ignores the row ids, which never leave the browser', () => {
        expect(sameProfileForm(form(), form())).toBe(true);
    });

    it('notices an edited answer', () => {
        expect(
            sameProfileForm(form({ interview: [newInterviewRow('First film?', 'Alien.')] }), form())
        ).toBe(false);
    });

    it('notices a removed row', () => {
        expect(sameProfileForm(form({ interview: [] }), form())).toBe(false);
    });

    it('notices a switched banner mode', () => {
        expect(sameProfileForm(form({ backdropMode: 'selected' }), form())).toBe(false);
    });

    it('notices a reordered banner selection', () => {
        const picked = ['tt0110912', 'tt0068646'];
        expect(
            sameProfileForm(
                form({ backdropMode: 'selected', backdropFilms: picked }),
                form({ backdropMode: 'selected', backdropFilms: [...picked].reverse() })
            )
        ).toBe(false);
    });
});

describe('the banner selection', () => {
    it('stores the films a member picked, in order', () => {
        const parsed = parseProfileForm(
            form({ backdropMode: 'selected', backdropFilms: ['tt0110912', 'tt0068646'] })
        );
        expect(parsed).toEqual({
            values: expect.objectContaining({
                backdropMode: 'selected',
                backdropFilms: ['tt0110912', 'tt0068646'],
            }),
        });
    });

    it('stores no films for a member back on their top-rated banner', () => {
        // The form keeps the picks — switching modes isn't deleting them, and a
        // member may switch back before saving — but nothing unread is stored.
        const parsed = parseProfileForm(
            form({ backdropMode: 'top-rated', backdropFilms: ['tt0110912'] })
        );
        expect(parsed).toEqual({
            values: expect.objectContaining({ backdropMode: 'top-rated', backdropFilms: [] }),
        });
    });

    it('refuses more films than the banner has panels', () => {
        const parsed = parseProfileForm(
            form({
                backdropMode: 'selected',
                backdropFilms: ['tt0110912', 'tt0068646', 'tt0108052', 'tt0111161'],
            })
        );
        expect(parsed).toEqual({ error: expect.stringContaining('at most') });
    });

    it('patches the whole selection when one film changes', () => {
        // An array field, like the interview: there is no merging a list of
        // three ids down to the one that moved.
        const next = values({ backdropMode: 'selected', backdropFilms: ['tt0110912'] });
        expect(buildProfilePatch(next, values())).toEqual({
            backdropMode: 'selected',
            backdropFilms: ['tt0110912'],
        });
    });

    it('sends an empty selection to clear one', () => {
        const baseline = values({ backdropMode: 'selected', backdropFilms: ['tt0110912'] });
        expect(buildProfilePatch(values(), baseline)).toEqual({
            backdropMode: 'top-rated',
            backdropFilms: [],
        });
    });
});

describe('the fantasy team name', () => {
    it('reads a team name the member set, and a blank one as unset', () => {
        expect(toProfileValues({ ...member, teamName: 'Real Criterion' }).teamName).toBe(
            'Real Criterion'
        );
        expect(toProfileValues({ ...member, teamName: '  ' }).teamName).toBeNull();
    });

    it('tidies it to one spaced line, and takes blank as the name it is given', () => {
        const parsed = parseProfileForm(form({ teamName: '  Real   Criterion ' }));
        expect('values' in parsed && parsed.values.teamName).toBe('Real Criterion');
        const blank = parseProfileForm(form({ teamName: '   ' }));
        expect('values' in blank && blank.values.teamName).toBeNull();
    });

    it('turns down one over the limit', () => {
        expect(parseProfileForm(form({ teamName: 'x'.repeat(41) }))).toEqual({
            error: "Your team's name is 41 characters; the limit is 40.",
        });
    });

    it('patches it only when it changed, and clears it with null', () => {
        expect(buildProfilePatch(values({ teamName: 'A' }), values())).toEqual({ teamName: 'A' });
        expect(buildProfilePatch(values(), values({ teamName: 'A' }))).toEqual({ teamName: null });
        expect(buildProfilePatch(values({ teamName: 'A' }), values({ teamName: 'A' }))).toEqual({});
    });
});
