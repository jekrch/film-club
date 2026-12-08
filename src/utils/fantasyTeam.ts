/**
 * A member's fantasy team is named for its franchise player, their first
 * character: the surname of that film's director and a nickname of the
 * member's own, one no one else in the club has. Ali: Fear Eats the Soul
 * (Fassbinder) might field the Fassbinder Bruisers; a Mike Leigh film, the
 * Leigh Champs. The first pick never changes, so neither does the name, year
 * to year.
 */

/** Team nicknames: each member gets one, and no two get the same. */
export const MASCOTS = [
    'Bruisers',
    'Busters',
    'Teamers',
    'Boppers',
    'Champs',
    'Bombers',
    'Brawlers',
    'Sluggers',
    'Hustlers',
    'Wreckers',
    'Rockets',
    'Smashers',
    'Stompers',
    'Rascals',
    'Scrappers',
    'Rumblers',
    'Ramblers',
    'Chargers',
    'Crushers',
    'Bashers',
    'Maulers',
    'Knockouts',
    'Hammers',
    'Thumpers',
];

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

/** A small, steady number from some text, to choose a nickname. */
const hashOf = (text: string): number => {
    let hash = 0;
    for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return hash;
};

/**
 * A member's nickname. Members claim theirs in the club's order (`members`):
 * each the one their name hashes to, or the next one free if someone before
 * them has it. A member who joins later comes last, so no one's changes.
 */
export const mascotFor = (member: string, members: string[] = []): string => {
    const key = (name: string) => name.trim().toLowerCase();
    const order = members.map(key);
    if (!order.includes(key(member))) order.push(key(member));
    const taken = new Set<number>();
    for (const name of order) {
        let i = hashOf(name) % MASCOTS.length;
        while (taken.has(i) && taken.size < MASCOTS.length) i = (i + 1) % MASCOTS.length;
        if (name === key(member)) return MASCOTS[i];
        taken.add(i);
    }
    return MASCOTS[0];
};

/** What a team's name was made from, for the slide that explains it. */
export interface TeamNaming {
    /** The first pick's director, as credited. */
    director: string;
    surname: string;
    /** The member's nickname (see {@link mascotFor}). */
    mascot: string;
}

/**
 * The name a member's team is given, from their first pick's film (see
 * above), and how: null `naming` for a film with no director, whose team
 * plays under the member's own name ("Andy Rockets"). `members` is the club's
 * members, in order, for the nickname.
 */
export const generatedTeam = (
    member: string,
    film: { director?: string | null },
    members: string[] = []
): { name: string; naming: TeamNaming | null } => {
    const mascot = mascotFor(member, members);
    const surname = directorSurname(film.director);
    if (!surname) return { name: `${member} ${mascot}`, naming: null };
    return {
        name: `${surname} ${mascot}`,
        naming: { director: (film.director ?? '').split(',')[0].trim(), surname, mascot },
    };
};

/** Just the name a team is given (see {@link generatedTeam}). */
export const fantasyTeamName = (
    member: string,
    film: { director?: string | null },
    members: string[] = []
): string => generatedTeam(member, film, members).name;

/**
 * A member's team's name: the one they gave it themselves (`teamName` on
 * their profile), else the one it's given, which is kept either way.
 */
export const fantasyTeam = (
    member: { name: string; teamName?: string },
    film: { director?: string | null },
    members: string[] = []
): { name: string; generated: string; custom: boolean; naming: TeamNaming | null } => {
    const { name: generated, naming } = generatedTeam(member.name, film, members);
    const own = member.teamName?.trim();
    return { name: own || generated, generated, custom: !!own, naming };
};
