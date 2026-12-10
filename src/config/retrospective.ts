import { YOUTUBE_KEY_PATTERN } from '../utils/youtube';

/**
 * The music a reader can choose for a retrospective, on its cover.
 *
 * Each is a YouTube video key — the eleven characters after `v=` in a watch
 * link. The first is the default for a reader who hasn't chosen. The chosen one plays on repeat; the rest are queued after it in this
 * order (wrapping round), so the player's own next and previous buttons move
 * between them. Nothing changes song unless the reader skips.
 *
 * To audition a video without editing this file, open a report with
 * `?track=<key>` on the end of its address; it is added to the front of the
 * choices and selected.
 */
export interface Track {
    /** Stable, for remembering the reader's choice. */
    id: string;
    /** What the choice is called on the cover and in the deck's bar. */
    label: string;
    youtube: string;
    /**
     * Where to begin, in seconds, to skip an intro, a logo or a quiet opening.
     * Repeats come back here too. Leave out to begin at the start.
     */
    start?: number;
}

export const SOUNDTRACKS: Track[] = [
    { id: 'jurassic-park', label: 'Jurassic Park', youtube: 'msimASAXoys' },
    { id: 'back-to-the-future', label: 'Back to the Future', youtube: 'e8TZbze72Bc' },
    { id: 'robin-hood', label: 'Robin Hood: Prince of Thieves', youtube: 'maA5bCx3_Jk' },
    { id: 'indiana-jones', label: 'Indiana Jones', youtube: '-bTpp8PQSog' },
    { id: 'magnificent-seven', label: 'The Magnificent Seven', youtube: '8XDB7GMnbUQ' },
    { id: 'the-odyssey', label: 'The Odyssey', youtube: '8DVfI_Muv_A' },
    { id: 'akira', label: 'Akira', youtube: 'Nja0Obgg2gU' },
];

/** The choices for a report, a `?track=` audition first when there is one. */
export const soundtrackChoices = (audition: string | null): Track[] =>
    audition && YOUTUBE_KEY_PATTERN.test(audition)
        ? [{ id: `audition-${audition}`, label: 'Audition', youtube: audition }, ...SOUNDTRACKS]
        : SOUNDTRACKS;

/** The cover's choice of no music at all. */
export const NO_MUSIC = 'none';

/**
 * The music a show opens with. The address's `?music=` first, so a link
 * carries it, then this browser's last choice, then the first choice (an
 * audition, when there is one; otherwise the first score). Silence is never
 * the default: it's only ever kept for a reader who chose it here, so a link
 * from someone who turned the music off doesn't turn it off for whoever opens
 * it.
 */
export const openingMusic = (
    choices: Track[],
    asked: string | null,
    remembered: string | null
): string => {
    const isTrack = (id: string | null): id is string => choices.some((c) => c.id === id);
    if (isTrack(asked)) return asked;
    if (asked === NO_MUSIC && remembered === NO_MUSIC) return NO_MUSIC;
    if (choices !== SOUNDTRACKS) return choices[0].id;
    if (isTrack(remembered) || remembered === NO_MUSIC) return remembered;
    return choices[0].id;
};

/**
 * The choices in the order the player queues them: the chosen one first, then
 * those after it, then those before. Empty when `id` isn't one of them.
 */
export const playOrder = (choices: Track[], id: string): Track[] => {
    const at = choices.findIndex((c) => c.id === id);
    return at < 0 ? [] : [...choices.slice(at), ...choices.slice(0, at)];
};

/**
 * The years a member was with the club, by lowercase name, for anyone who
 * joined after it began or has since left. Both ends are inclusive.
 *
 * `joined` absent means they were there from the start. Scores they put in the
 * sheet for screenings before it were films caught up on afterwards, so they
 * don't count them in as a member that year.
 *
 * `left` absent means they're still with the club, for as long as they're on
 * the selection queue. A past member needs it to appear in the years they were
 * there; without one they're treated as never having been a member.
 */
export const CLUB_YEARS: Record<string, { joined?: number; left?: number }> = {
    gabe: { joined: 2023 },
    mark: { left: 2021 },
};

/**
 * The club deck's welcome cards, by lowercase name: one for each newcomer, in
 * the year they arrived, just after the title card. A member's year is the one
 * they joined in {@link CLUB_YEARS}; anyone off the roster, like the intern,
 * needs a `year` here. A member who joins without an entry gets
 * {@link DEFAULT_WELCOME}.
 */
export const WELCOMES: Record<string, { line: string; year?: number }> = {
    gabe: { line: 'The committee gained a new criterioner' },
    greg: { line: 'The committee welcomed our first intern', year: 2025 },
};

export const DEFAULT_WELCOME = 'The committee gained a new criterioner';

/**
 * A bonus slide after the club deck's popcorn pod slide: a fun fact tying the
 * year's pods together through someone who turns up in both worlds. Images
 * are TMDb's, by URL, or a crop of one under `public/images/films` when the
 * frame needs tightening to read at slide size.
 */
export interface PopcornPodFact {
    person: { name: string; image: string };
    /** The fact, as a sentence. */
    line: string;
    /** Where they turned up, a still each, in the order told. */
    credits: { title: string; year: number; role: string; still: string; to?: string }[];
}

export const POPCORN_POD_FACTS: Record<number, PopcornPodFact> = {
    2026: {
        person: {
            name: 'Bill Irwin',
            image: 'https://image.tmdb.org/t/p/h632/bAV5qsljgiHQkn3QluB5clVYC13.jpg',
        },
        line: "The man who played the Cyclops in The Odyssey also played Channing Robertson, Elizabeth Holmes's Stanford mentor and first backer, in The Dropout.",
        credits: [
            {
                title: 'The Odyssey',
                year: 2026,
                role: 'Polyphemus, the Cyclops',
                still: '/images/films/tt33764258-cyclops.jpg',
                to: '/films/tt33764258',
            },
            {
                title: 'The Dropout',
                year: 2022,
                role: 'Channing Robertson',
                still: 'https://image.tmdb.org/t/p/w780/om0qTVdQP3EbwrDOs1VzaTDbGPv.jpg',
            },
        ],
    },
};

/**
 * People playing themselves whom the cast credits under a part's name rather
 * than as "Self", by film imdbID. The "As themselves" slide counts them too.
 */
export const PLAYING_THEMSELVES: Record<string, string[]> = {
    tt0116650: ['Maggie Cheung'], // Irma Vep, credited as "Maggie"
};

/**
 * Members, by lowercase name, whose review never opens the club words slide:
 * someone else's goes first whenever anyone else is quoted.
 */
export const WORDS_NEVER_FIRST: string[] = ['jacob'];

/**
 * A review to quote by its thread id alone, or with the line of it to quote:
 * the slide otherwise quotes its opening, as many whole sentences as fit. A
 * line is quoted only while the review still says it word for word, so an
 * edited review is never misquoted; failing that, the opening is used.
 */
export type FeaturedReview = string | { id: string; excerpt: string };

/**
 * The reviews the club retrospective quotes on its words slide, by thread id,
 * in the order shown. Any that no longer exist for the year are skipped and
 * the slide is topped up with the fullest reviews instead.
 */
export const FEATURED_CLUB_REVIEWS: FeaturedReview[] = [
    'log-Gabe-tt0046478', // Ugetsu
    'log-Jacob-tt0066858', // The Boy Friend
    'log-Gabe-tt0040155', // Berlin Express
    'log-Jacob-tt0021884', // Frankenstein
];

/**
 * A member's film age (see `filmAge` in `retrospectiveUtils`): the year they
 * watched like someone who came of age in, turned into an age.
 *
 * - `anchor`: how old someone is in the year they came of age.
 * - `liked`: the least score a film counts at; only the films they liked most count.
 * - `minAny`: below this many such films, there's no age.
 */
export const FILM_AGE = {
    anchor: 16,
    min: 18,
    max: 99,
    liked: 8,
    minAny: 5,
} as const;

/**
 * The stars a member's age twin is steered to (see `ageTwin` in
 * `retrospectiveUtils`): household-name Hollywood actors, about one a year of
 * age from the early forties to the late seventies, where film ages fall. Meant
 * to be a little hokey (Keanu in Johnny Mnemonic): pick the fun star over the
 * prestigious one, and their silliest hit for what they're known for.
 *
 * The nearest to the member's age wins. At the same age, one in a film the
 * member scored, club or logged, beats one they hadn't seen, and is shown with
 * that film; otherwise with the film they're best known for. Only failing any
 * star near their age, anyone their age from their films. Matched by TMDb id, so the club's own data needn't know a birthday.
 * Living only: take anyone out who dies. Headshots are TMDb's.
 */
export interface AgeTwinStar {
    tmdbId: number;
    name: string;
    /** `YYYY-MM-DD`, as TMDb has it. */
    birthday: string;
    profileUrl: string;
    knownFor: { title: string; year: string };
}

const tmdbFace = (file: string) => `https://image.tmdb.org/t/p/w185/${file}.jpg`;

export const AGE_TWIN_STARS: AgeTwinStar[] = [
    {
        tmdbId: 71070,
        name: 'Amanda Seyfried',
        birthday: '1985-12-03',
        profileUrl: tmdbFace('gtBUIpZ3dvLpOMIVORxE6sHSyZj'),
        knownFor: { title: 'Mean Girls', year: '2004' },
    },
    {
        tmdbId: 1813,
        name: 'Anne Hathaway',
        birthday: '1982-11-12',
        profileUrl: tmdbFace('nbccV2pMoyLTCeg5DQip24Eq0Jp'),
        knownFor: { title: 'The Princess Diaries', year: '2001' },
    },
    {
        tmdbId: 16828,
        name: 'Chris Evans',
        birthday: '1981-06-13',
        profileUrl: tmdbFace('3bOGNsHlrswhyW79uvIHH1V43JI'),
        knownFor: { title: 'The Avengers', year: '2012' },
    },
    {
        tmdbId: 6886,
        name: 'Christina Ricci',
        birthday: '1980-02-12',
        profileUrl: tmdbFace('m2cY5Er1loPgHkZYdFMEz6YeiwG'),
        knownFor: { title: 'Casper', year: '1995' },
    },
    {
        tmdbId: 11661,
        name: 'Kate Hudson',
        birthday: '1979-04-19',
        profileUrl: tmdbFace('s79lH1QzEg2fkXULKBxRmU9aNr8'),
        knownFor: { title: 'How to Lose a Guy in 10 Days', year: '2003' },
    },
    {
        tmdbId: 8691,
        name: 'Zoe Saldaña',
        birthday: '1978-06-19',
        profileUrl: tmdbFace('vQBwmsSOAd0JDaEcZ5p43J9xzsY'),
        knownFor: { title: 'Avatar', year: '2009' },
    },
    {
        tmdbId: 11863,
        name: 'Sarah Michelle Gellar',
        birthday: '1977-04-14',
        profileUrl: tmdbFace('xKe52w4tpv61ohz9iz75wNdzcwZ'),
        knownFor: { title: 'Scooby-Doo', year: '2002' },
    },
    {
        tmdbId: 368,
        name: 'Reese Witherspoon',
        birthday: '1976-03-22',
        profileUrl: tmdbFace('tOaoxTHESPPaiUq6JdasFGlaBP9'),
        knownFor: { title: 'Legally Blonde', year: '2001' },
    },
    {
        tmdbId: 11701,
        name: 'Angelina Jolie',
        birthday: '1975-06-04',
        profileUrl: tmdbFace('bXNxIKcJ5cNNW8QFrBPWcfTSu9x'),
        knownFor: { title: 'Hackers', year: '1995' },
    },
    {
        tmdbId: 6193,
        name: 'Leonardo DiCaprio',
        birthday: '1974-11-11',
        profileUrl: tmdbFace('wo2hJpn04vbtmh0B9utCFdsQhxM'),
        knownFor: { title: 'Titanic', year: '1997' },
    },
    {
        tmdbId: 41686,
        name: 'Neil Patrick Harris',
        birthday: '1973-06-15',
        profileUrl: tmdbFace('r2twLWLwDpKJ7JyhWsD1YsL7rJV'),
        knownFor: { title: 'Harold & Kumar Go to White Castle', year: '2004' },
    },
    {
        tmdbId: 880,
        name: 'Ben Affleck',
        birthday: '1972-08-15',
        profileUrl: tmdbFace('aTcqu8cI4wMohU17xTdqmXKTGrw'),
        knownFor: { title: 'Armageddon', year: '1998' },
    },
    {
        tmdbId: 1920,
        name: 'Winona Ryder',
        birthday: '1971-10-29',
        profileUrl: tmdbFace('8RVrlgtua8b53wmK7oZAAkm0N5O'),
        knownFor: { title: 'Beetlejuice', year: '1988' },
    },
    {
        tmdbId: 13240,
        name: 'Mark Wahlberg',
        birthday: '1971-06-05',
        profileUrl: tmdbFace('1Oc3XSLyb8hxmjmlgFENu582Kqw'),
        knownFor: { title: 'Boogie Nights', year: '1997' },
    },
    {
        tmdbId: 1892,
        name: 'Matt Damon',
        birthday: '1970-10-08',
        profileUrl: tmdbFace('aCvBXTAR9B1qRjIRzMBYhhbm1fR'),
        knownFor: { title: 'The Bourne Identity', year: '2002' },
    },
    {
        tmdbId: 9778,
        name: 'Ice Cube',
        birthday: '1969-06-15',
        profileUrl: tmdbFace('jQ3lzhLHfLkgsrDWObgKGVpdfq8'),
        knownFor: { title: 'Anaconda', year: '1997' },
    },
    {
        tmdbId: 887,
        name: 'Owen Wilson',
        birthday: '1968-11-18',
        profileUrl: tmdbFace('5A46lNOwmpX77jAdhyKxU7e2Hub'),
        knownFor: { title: 'Zoolander', year: '2001' },
    },
    {
        tmdbId: 1204,
        name: 'Julia Roberts',
        birthday: '1967-10-28',
        profileUrl: tmdbFace('fQacAdIa1WUNChQ6FgEko13eqOA'),
        knownFor: { title: 'Pretty Woman', year: '1990' },
    },
    {
        tmdbId: 19292,
        name: 'Adam Sandler',
        birthday: '1966-09-09',
        profileUrl: tmdbFace('iTMnXrPfC1rmom6a9q4hy6YSJWG'),
        knownFor: { title: 'Happy Gilmore', year: '1996' },
    },
    {
        tmdbId: 3223,
        name: 'Robert Downey Jr.',
        birthday: '1965-04-04',
        profileUrl: tmdbFace('5qHNjhtjMD4YWH3UP0rm4tKwxCL'),
        knownFor: { title: 'Iron Man', year: '2008' },
    },
    {
        tmdbId: 6384,
        name: 'Keanu Reeves',
        birthday: '1964-09-02',
        profileUrl: tmdbFace('kEoUZKEG7dzbCESDjd0CKAN1r0n'),
        knownFor: { title: 'The Matrix', year: '1999' },
    },
    {
        tmdbId: 9994,
        name: 'Helen Hunt',
        birthday: '1963-06-15',
        profileUrl: tmdbFace('bdhW2Ra84cJG3B5RDzUO6niUTO7'),
        knownFor: { title: 'Twister', year: '1996' },
    },
    {
        tmdbId: 500,
        name: 'Tom Cruise',
        birthday: '1962-07-03',
        profileUrl: tmdbFace('maf8PhSvDCdEwjEMbYfGpojR5RP'),
        knownFor: { title: 'Top Gun', year: '1986' },
    },
    {
        tmdbId: 1461,
        name: 'George Clooney',
        birthday: '1961-05-06',
        profileUrl: tmdbFace('dt0a7DT0SQeHb7NpURD6ifyEzsN'),
        knownFor: { title: "Ocean's Eleven", year: '2001' },
    },
    {
        tmdbId: 1231,
        name: 'Julianne Moore',
        birthday: '1960-12-03',
        profileUrl: tmdbFace('3YF19rWusxWfEI59ZM33dFhasRq'),
        knownFor: { title: 'The Big Lebowski', year: '1998' },
    },
    {
        tmdbId: 19,
        name: 'Allison Janney',
        birthday: '1959-11-19',
        profileUrl: tmdbFace('AnpevvFjyFPRL3vDGo7o1Woina1'),
        knownFor: { title: 'I, Tonya', year: '2017' },
    },
    {
        tmdbId: 10182,
        name: 'Ving Rhames',
        birthday: '1959-05-12',
        profileUrl: tmdbFace('tOVDvu1EQP78AwaUw6uh1wN818E'),
        knownFor: { title: 'Pulp Fiction', year: '1994' },
    },
    {
        tmdbId: 1160,
        name: 'Michelle Pfeiffer',
        birthday: '1958-04-29',
        profileUrl: tmdbFace('lm2kLVjQPXpnVLREzUdBlwMIV4R'),
        knownFor: { title: 'Scarface', year: '1983' },
    },
    {
        tmdbId: 3910,
        name: 'Frances McDormand',
        birthday: '1957-06-23',
        profileUrl: tmdbFace('gBkoteKZshmQXEyEoyT6WE7N0tF'),
        knownFor: { title: 'Raising Arizona', year: '1987' },
    },
    {
        tmdbId: 31,
        name: 'Tom Hanks',
        birthday: '1956-07-09',
        profileUrl: tmdbFace('oFvZoKI6lvU03n4YoNGAll9rkas'),
        knownFor: { title: 'Big', year: '1988' },
    },
    {
        tmdbId: 5292,
        name: 'Denzel Washington',
        birthday: '1954-12-28',
        profileUrl: tmdbFace('jj2Gcobpopokal0YstuCQW0ldJ4'),
        knownFor: { title: 'Training Day', year: '2001' },
    },
    {
        tmdbId: 8891,
        name: 'John Travolta',
        birthday: '1954-02-18',
        profileUrl: tmdbFace('ap8eEYfBKTLixmVVpRlq4NslDD5'),
        knownFor: { title: 'Face/Off', year: '1997' },
    },
    {
        tmdbId: 3905,
        name: 'William H. Macy',
        birthday: '1950-03-13',
        profileUrl: tmdbFace('hdVEGSrP8qWlJnt0v5vSVcGOjy7'),
        knownFor: { title: 'Fargo', year: '1996' },
    },
    {
        tmdbId: 1229,
        name: 'Jeff Bridges',
        birthday: '1949-12-04',
        profileUrl: tmdbFace('xms1RAY6q7Lzp7wNeRCB0kzhucn'),
        knownFor: { title: 'The Big Lebowski', year: '1998' },
    },
];

/**
 * The film a member's character comes from, by lowercase name and year, in
 * place of their favourite: for a film they'd name as theirs that the scores
 * don't show yet, such as one the club hasn't screened.
 */
export const CHARACTER_FILMS: Record<string, Record<number, string>> = {
    // Where Is the Friend's House?, ahead of its screening.
    joey: { 2026: 'tt0093342' },
};

/**
 * A film's lead, set by hand where the cast list doesn't say it well: the
 * character's name as the film has it, who played them, the still that is
 * them, and a line of theirs from the film, word for word as the English
 * subtitles have it (keep it short). Anything left out comes from the cast
 * list (its first billed part) and the film's own stills, with no quote.
 * Stills are TMDb's, by URL, or one under `public/images/films`.
 *
 * `focus` is where their face is in the still, as fractions of its width and
 * height from the top left, so the closing card can crop it clear of the
 * member's face.
 */
export interface FilmLead {
    character?: string;
    actor?: string;
    still?: string;
    focus?: { x: number; y: number };
    quote?: string;
}

export const FILM_LEADS: Record<string, FilmLead> = {
    tt0093342: {
        character: 'Ahmad',
        // Ahmad holding up both notebooks, his and Nematzadeh's.
        still: 'https://image.tmdb.org/t/p/w1280/nUZuknTYxL7K0iwxjevf5F0Hrzi.jpg',
        focus: { x: 0.57, y: 0.45 },
        // To his mother, who says he can play once his homework's done (Criterion subtitles).
        quote: "I don't want to play. I want to return his notebook.",
    },
    tt0116650: {
        // Maggie in costume between takes, her own face for once.
        still: 'https://image.tmdb.org/t/p/w1280/iK3JJvaWg67dQQyob3SqDsnQpHo.jpg',
        focus: { x: 0.62, y: 0.24 },
        // To the journalist calling French cinema a crypt (4Columns).
        quote: "I think there are different audiences for different films. And there's nothing wrong with that.",
    },
    tt0101889: {
        // Parry in his lair, sword raised.
        still: 'https://image.tmdb.org/t/p/w1280/sogo3Ky5y4VetuauDpcpbVAnMjC.jpg',
        focus: { x: 0.53, y: 0.48 },
        quote: "There's three things in this world that you need: Respect for all kinds of life, a nice bowel movement on a regular basis, and a navy blazer.",
    },
    tt0065234: {
        // The cast list credits him as "Z"; the film's people call him the Deputy.
        character: 'The Deputy',
        // Striding through the police lines in the tan suit.
        still: 'https://image.tmdb.org/t/p/w1280/tJBV5dxLKC0UjOBuDprJvLkEWtI.jpg',
        focus: { x: 0.63, y: 0.14 },
        // From his speech at the rally.
        quote: 'The truth is the start of powerful, united action.',
    },

    // ---- 2025 ----
    tt0057427: {
        // Looking up, lit, in the crowd outside the courts.
        still: 'https://image.tmdb.org/t/p/w1280/ciC1MRPPcvCpULFRh0FvSvdgKeX.jpg',
        focus: { x: 0.45, y: 0.38 },
        // To Hastler, the advocate he's dismissing.
        quote: "So I've lost my case. What of it?",
    },
    tt0072417: {
        // Laughing, in the fur collar.
        still: 'https://image.tmdb.org/t/p/w1280/f0Rz460vTk5h84Qo0idki8CKCg6.jpg',
        focus: { x: 0.58, y: 0.38 },
        // To Nick, home from the hospital.
        quote: 'Tell me what you want me to be.',
    },
    tt0063555: {
        // The cast list's first part is the poet's father; the film is the poet's.
        character: 'The Poet',
        actor: 'Melkon Alekyan',
        // The young poet among the books drying on the roof.
        still: 'https://image.tmdb.org/t/p/w1280/jBRrkBp1LDrKHEt0piJAHJH978g.jpg',
        focus: { x: 0.7, y: 0.45 },
        // The opening, in his voice; translations vary.
        quote: 'I am the man whose life and soul are torture.',
    },

    // ---- 2024 ----
    tt13599944: {
        // The film's own stills are all of the ensemble; this is her, cropped to a
        // still's shape from a portrait.
        still: '/images/films/tt13599944-lead.jpg',
        focus: { x: 0.53, y: 0.42 },
        quote: 'I am absolutely serious about this, sir.',
    },
    tt0060107: {
        // Hooded, in the ruined monastery yard.
        still: 'https://image.tmdb.org/t/p/w1280/alzI27dPgb0n6RWb87MbFq98DFx.jpg',
        focus: { x: 0.47, y: 0.3 },
        // To Boriska, breaking his vow of silence at the end.
        quote: "You'll cast bells, I'll paint icons.",
    },
    tt0066993: {
        // Head tilted, in the white chapel.
        still: 'https://image.tmdb.org/t/p/w1280/brA5IjnrSX2ElMgK1s0weiyDtrl.jpg',
        focus: { x: 0.4, y: 0.32 },
        // Her first words, to the sisters.
        quote: 'Why have you left your devotions?',
    },

    // ---- 2023 ----
    tt0089374: {
        // "Sergeant 'Kevin' Chan Ka-Kui" in the cast list.
        character: 'Chan Ka-Kui',
        // On the motorbike, in uniform.
        still: 'https://image.tmdb.org/t/p/w1280/hSW4WquagsDA42zmmABa7fssohm.jpg',
        focus: { x: 0.62, y: 0.25 },
        quote: "Do you know what happened to four other witnesses who said that? … Uh—nothing happened to them. They're all doing fine. But something could happen.",
    },
    tt1379182: {
        // The cast list bills the Father first, but he's in none of the stills; she's the film's story.
        character: 'Older Daughter',
        actor: 'Angeliki Papoulia',
        // After the dumbbell. A close-up: marked at her mouth, so her chin clears the member's face.
        still: 'https://image.tmdb.org/t/p/w1280/mIuO2lahGmOEuqaCu8cu3oelYkX.jpg',
        focus: { x: 0.68, y: 0.5 },
        quote: 'Do you know what Dad will do if he finds out I lick your keyboard?',
    },

    // ---- 2022 ----
    tt0171685: {
        // Looking up at the sky.
        still: 'https://image.tmdb.org/t/p/w1280/qESiiTcnta3PXD2lO5NUJHJPHck.jpg',
        focus: { x: 0.52, y: 0.4 },
        quote: 'Tom Jones is shite, Anne Marie.',
    },
    tt0112769: {
        // In her apron, with the shotgun.
        still: 'https://image.tmdb.org/t/p/w1280/Ap3g6UoEMVxMtUE9rre15nCSaUn.jpg',
        focus: { x: 0.6, y: 0.25 },
        // Her answer to almost anything, the Lelièvres' questions included.
        quote: "I don't know.",
    },
    tt0100142: {
        // In white tie, between Jane and Cynthia.
        still: 'https://image.tmdb.org/t/p/w1280/AdwIRz4bKUtvyyT8NPZZN6Zin22.jpg',
        focus: { x: 0.5, y: 0.27 },
        // To Audrey, asked which Jane Austen he's read.
        quote: "I don't read novels. I prefer good literary criticism.",
    },

    // ---- 2021 ----
    tt0048473: {
        // The cast list bills his father first; the film and the stills are Apu's.
        character: 'Apu',
        actor: 'Subir Banerjee',
        // One eye open, waking.
        still: 'https://image.tmdb.org/t/p/w1280/fD1tLt47HyhOHp9qjuGQ6SUNYQI.jpg',
        focus: { x: 0.6, y: 0.38 },
        quote: 'Is she asleep?',
    },
    tt2258281: {
        // Among the nuns and the priest, in her headscarf.
        still: 'https://image.tmdb.org/t/p/w1280/osmHicRpbJx9ryf2v0mCtigptQo.jpg',
        focus: { x: 0.5, y: 0.42 },
        quote: 'All that she wishes is to not be alone any more.',
    },
    tt0062136: {
        // Looking down over the office cubicles.
        still: 'https://image.tmdb.org/t/p/w1280/pKX8G6IN8ZCRvKeHh6ctqoHZl0K.jpg',
        focus: { x: 0.65, y: 0.42 },
        // Barbara asks how to say "drugstore" in French.
        quote: 'Drugstore.',
    },

    // ---- 2020 ----
    tt0123948: {
        // Alone, in the coat.
        still: 'https://image.tmdb.org/t/p/w1280/1son1inSL9AHKYhYfOtOdENi0CH.jpg',
        focus: { x: 0.47, y: 0.25 },
        // To Mamiya, in the interrogation.
        quote: "You can't get out of here.",
    },
    tt0071141: {
        // Facing us, Ali behind her in his blue suit.
        still: 'https://image.tmdb.org/t/p/w1280/hVDZwpNqQ4CwFo1SV1UN3Rugolf.jpg',
        focus: { x: 0.42, y: 0.76 },
        // To Ali, when they dance.
        quote: "When we're together, we must be nice to each other.",
    },
    tt0107653: {
        // Round the door.
        still: 'https://image.tmdb.org/t/p/w1280/uIh3mW3AuSM7ww7NYtvSWDQ1zc7.jpg',
        // Marked at his nose, so his chin clears the member's face.
        focus: { x: 0.48, y: 0.4 },
        quote: 'Resolve is never stronger in the morning, after the night it was never weaker.',
    },
};

/**
 * Where the face is in a still that a closing card uses as its key art or in
 * its team photo, keyed by the still's file name (any size or route of it),
 * as fractions of its width and height from the top left. A card crops a
 * still to put this point between the masthead and the member's own face;
 * one with no entry is cropped from its middle, which can leave the member's
 * face sitting right over the one in the still. A lead's `focus` in
 * `FILM_LEADS` takes precedence for its own still. For a close-up, mark
 * lower than the eyes, about the nose or mouth, so the chin clears the
 * member's face as well.
 */
export const STILL_FOCUS: Record<string, { x: number; y: number }> = {
    // The Boy Friend (tt0066858): in the skullcap, square on, close; her nose.
    'uv7TlTv7IXv8AEOiK2XgFBigYnS.jpg': { x: 0.53, y: 0.55 },
    // Dogtooth (tt1379182): as its lead in FILM_LEADS has it, for where it's
    // another face's key art.
    'mIuO2lahGmOEuqaCu8cu3oelYkX.jpg': { x: 0.68, y: 0.5 },
    // The Devils (tt0066993): Sister Jeanne before the altar, looking up.
    'tt0066993-backdrop.jpg': { x: 0.48, y: 0.52 },
    // Andrei Rublev (tt0060107): Boriska against the carved stone.
    'tt0060107-backdrop.jpg': { x: 0.47, y: 0.45 },
    // Pather Panchali (tt0048473): Apu, very close, looking off.
    'wadoNHCMPElgYuOqLxqDQqXpTMx.jpg': { x: 0.35, y: 0.5 },
};
