import { MASCOTS, directorSurname, fantasyTeam, fantasyTeamName, mascotFor } from './fantasyTeam';

describe('directorSurname', () => {
    it('takes the first credited director’s surname', () => {
        expect(directorSurname('Rainer Werner Fassbinder')).toBe('Fassbinder');
        expect(directorSurname('Michael Powell, Emeric Pressburger')).toBe('Powell');
        expect(directorSurname('Jackie Chan')).toBe('Chan');
    });

    it('takes the family name of a name written family name first', () => {
        expect(directorSurname('Wong Kar-wai')).toBe('Wong');
        expect(directorSurname('Hou Hsiao-hsien')).toBe('Hou');
    });

    it('has none without a director', () => {
        expect(directorSurname('')).toBeNull();
        expect(directorSurname('N/A')).toBeNull();
        expect(directorSurname(undefined)).toBeNull();
    });
});

describe('fantasyTeamName', () => {
    const club = ['Andy', 'Gabe', 'Jacob', 'Joey', 'Mark'];

    it('names a team for its first pick’s director and the member’s nickname', () => {
        const ali = { director: 'Rainer Werner Fassbinder', country: 'West Germany' };
        expect(fantasyTeamName('Jacob', ali, club)).toBe(`Fassbinder ${mascotFor('Jacob', club)}`);
        expect(fantasyTeamName('Joey', { director: 'Mike Leigh' }, club)).toMatch(/^Leigh \w+$/);
    });

    it('falls back on the member without a director', () => {
        expect(fantasyTeamName('Andy', {}, club)).toBe(`Andy ${mascotFor('Andy', club)}`);
    });
});

describe('mascotFor', () => {
    it('gives no two members the same nickname', () => {
        const many = Array.from({ length: MASCOTS.length }, (_, i) => `Member ${i}`);
        expect(new Set(many.map((m) => mascotFor(m, many))).size).toBe(MASCOTS.length);
    });

    it('keeps everyone’s when someone joins after them', () => {
        const club = ['Andy', 'Gabe', 'Jacob', 'Joey', 'Mark'];
        const later = [...club, 'Newcomer', 'Another'];
        for (const m of club) expect(mascotFor(m, later)).toBe(mascotFor(m, club));
    });

    it('ignores case and stays the same without the club', () => {
        expect(mascotFor('joey', ['Andy', 'Joey'])).toBe(mascotFor('Joey', ['Andy', 'Joey']));
        expect(MASCOTS).toContain(mascotFor('Joey'));
    });
});

describe('fantasyTeam', () => {
    const naked = { director: 'Mike Leigh' };
    const leigh = `Leigh ${mascotFor('Joey')}`;

    it('goes by the name the member gave it, keeping the one it’s given', () => {
        expect(fantasyTeam({ name: 'Joey', teamName: ' Real Criterion ' }, naked)).toMatchObject({
            name: 'Real Criterion',
            generated: leigh,
            custom: true,
        });
    });

    it('goes by the name it’s given when they haven’t named it', () => {
        expect(fantasyTeam({ name: 'Joey' }, naked)).toMatchObject({
            name: leigh,
            custom: false,
        });
        expect(fantasyTeam({ name: 'Joey', teamName: '  ' }, naked).custom).toBe(false);
    });
});
