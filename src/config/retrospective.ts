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
};
