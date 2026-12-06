import { directorSurname, fantasyTeam, fantasyTeamName } from './fantasyTeam';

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
    it('names a team for its first pick’s director, as a club from the film’s country', () => {
        const ali = { director: 'Rainer Werner Fassbinder', country: 'West Germany' };
        expect(fantasyTeamName('Jacob', ali)).toBe('Borussia Fassbinder');
        expect(fantasyTeamName('Joey', { director: 'Mike Leigh', country: 'United Kingdom' })).toBe(
            'Leigh United'
        );
        expect(fantasyTeamName('Gabe', { director: 'Jackie Chan', country: 'Hong Kong' })).toBe(
            'Kitchee Chan'
        );
    });

    it('goes by the first country of several, and anywhere else is plain FC', () => {
        const name = fantasyTeamName('Andy', {
            director: 'Kiyoshi Kurosawa',
            country: 'Japan, France',
        });
        expect(name).toMatch(/^Kurosawa (Antlers|Frontale|Reds)$/);
        expect(fantasyTeamName('Andy', { director: 'A Name', country: 'Atlantis' })).toMatch(
            /^(FC|Sporting|Athletic) Name$/
        );
    });

    it('falls back on the member without a director', () => {
        expect(fantasyTeamName('Andy', {})).toBe('Andy FC');
    });
});

describe('fantasyTeam', () => {
    const naked = { director: 'Mike Leigh', country: 'United Kingdom' };

    it('goes by the name the member gave it, keeping the one it’s given', () => {
        expect(fantasyTeam({ name: 'Joey', teamName: ' Real Criterion ' }, naked)).toMatchObject({
            name: 'Real Criterion',
            generated: 'Leigh United',
            custom: true,
        });
    });

    it('goes by the name it’s given when they haven’t named it', () => {
        expect(fantasyTeam({ name: 'Joey' }, naked)).toMatchObject({
            name: 'Leigh United',
            custom: false,
        });
        expect(fantasyTeam({ name: 'Joey', teamName: '  ' }, naked).custom).toBe(false);
    });
});
