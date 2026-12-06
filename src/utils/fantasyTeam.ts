/**
 * A member's fantasy team is named for its franchise player, their first
 * character: after the director of that film, in the style of a football
 * club from the film's country. Ali: Fear Eats the Soul (West Germany,
 * Fassbinder) fields Borussia Fassbinder; a Mike Leigh film, Leigh United.
 * The first pick never changes, so neither does the name, year to year.
 */

/** Club names by country, `{}` where the director goes. */
const CLUBS: [RegExp, string[]][] = [
    [
        /United Kingdom|England|Scotland|Wales|Ireland/,
        ['{} United', '{} Hotspur', '{} Wanderers', '{} Athletic'],
    ],
    [
        /Soviet Union|Russia|Georgia|Armenia|Ukraine|Belarus|Kazakhstan/,
        ['Dynamo {}', 'Lokomotiv {}', 'Spartak {}', 'Torpedo {}'],
    ],
    [/Germany|Austria/, ['Borussia {}', 'Eintracht {}', 'Fortuna {}', 'Bayer {}']],
    [/Italy/, ['Inter {}', 'AC {}']],
    [
        /France|Belgium|Luxembourg|Switzerland|Tunisia|Algeria|Morocco|Senegal|Mali/,
        ['Olympique {}', 'Stade {}', 'Racing Club {}'],
    ],
    [
        /Spain|Mexico|Argentina|Chile|Colombia|Peru|Uruguay|Cuba/,
        ['Real {}', 'Atlético {}', 'Deportivo {}'],
    ],
    [/Portugal/, ['Sporting {}', 'Vitória {}']],
    [/Brazil/, ['Clube Atlético {}', 'Esporte Clube {}']],
    [/Japan/, ['{} Antlers', '{} Frontale', '{} Reds']],
    [/Korea/, ['{} Steelers', '{} Hyundai']],
    [/Hong Kong|Taiwan/, ['{} Rangers', 'Kitchee {}']],
    [/China/, ['Shanghai {}', 'Beijing {}']],
    [/Sweden|Norway|Denmark|Finland|Iceland/, ['IFK {}', 'AIK {}']],
    [
        /Czech|Slovak|Poland|Hungary|Yugoslavia|Serbia|Croatia|Romania|Bulgaria/,
        ['Sparta {}', 'Dinamo {}', 'Slavia {}', 'Legia {}'],
    ],
    [/Greece|Cyprus/, ['AEK {}', 'PAOK {}', 'Panathinaikos {}']],
    [/Netherlands/, ['PSV {}', 'Ajax {}']],
    [/Iran/, ['Persepolis {}', 'Esteghlal {}']],
    [/India/, ['{} Bagan', '{} Blasters']],
    [/United States|Canada|Australia/, ['{} Galaxy', 'Inter {}', 'Real {}']],
];
const ANYWHERE = ['FC {}', 'Sporting {}', 'Athletic {}'];

/**
 * The name a director goes by: the surname of the first credited, or for a
 * name written family name first (Wong Kar-wai, Hou Hsiao-hsien), the first.
 */
export const directorSurname = (director: string | null | undefined): string | null => {
    const first = (director ?? '').split(',')[0].trim();
    if (!first || first === 'N/A') return null;
    const parts = first.split(/\s+/).filter((p) => !/^(jr|sr)\.?$/i.test(p));
    const last = parts[parts.length - 1];
    return parts.length > 1 && /-\p{Ll}/u.test(last) ? parts[0] : last;
};

/** A small, steady number from some text, to choose among a country's clubs. */
const hashOf = (text: string): number => {
    let hash = 0;
    for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return hash;
};

/** What a team's name was made from, for the slide that explains it. */
export interface TeamNaming {
    /** The first pick's director, as credited. */
    director: string;
    surname: string;
    /** The film's country, or null when it isn't one with clubs of its own. */
    country: string | null;
    /** The ways that country's clubs are named, the director's name in each: the one chosen among them. */
    clubs: string[];
}

/**
 * The name a member's team is given, from their first pick's film (see
 * above), and how: null `naming` for a film with no director, whose team
 * plays as "<Name> FC".
 */
export const generatedTeam = (
    member: string,
    film: { director?: string | null; country?: string | null }
): { name: string; naming: TeamNaming | null } => {
    const surname = directorSurname(film.director);
    if (!surname) return { name: `${member} FC`, naming: null };
    const country = (film.country ?? '').split(',')[0].trim();
    const found = CLUBS.find(([pattern]) => pattern.test(country));
    const clubs = (found?.[1] ?? ANYWHERE).map((club) => club.replace('{}', surname));
    return {
        name: clubs[hashOf(member.toLowerCase() + surname) % clubs.length],
        naming: {
            director: (film.director ?? '').split(',')[0].trim(),
            surname,
            country: found ? country : null,
            clubs,
        },
    };
};

/** Just the name a team is given (see {@link generatedTeam}). */
export const fantasyTeamName = (
    member: string,
    film: { director?: string | null; country?: string | null }
): string => generatedTeam(member, film).name;

/**
 * A member's team's name: the one they gave it themselves (`teamName` on
 * their profile), else the one it's given, which is kept either way.
 */
export const fantasyTeam = (
    member: { name: string; teamName?: string },
    film: { director?: string | null; country?: string | null }
): { name: string; generated: string; custom: boolean; naming: TeamNaming | null } => {
    const { name: generated, naming } = generatedTeam(member.name, film);
    const own = member.teamName?.trim();
    return { name: own || generated, generated, custom: !!own, naming };
};
