import type { Film } from '../../../types/film';
import { prefersReducedMotion } from '../../../utils/motion';
import { memberSlug } from '../../../types/watched';
import type { Standout } from '../../../utils/retrospectiveUtils';

/** The slides' small formatting helpers, kept apart from components for fast refresh. */

const WORDS = [
    'no',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
];

/** "four", "eleven", "23": words to twelve, as prose spells them. */
export const numberWord = (n: number): string => WORDS[n] ?? String(n);

/** When a slide's headline, its step 0, starts to show, in seconds. */
const HEADLINE_AT = 0.3;
/**
 * When its first line after the headline does: once the headline has finished
 * coming in and sat a moment on its own.
 */
const FOLLOW_AT = 1.8;
/** Each step after the first. */
const STEP_S = 0.7;

/**
 * When a slide's line revealed at `step` starts to show, in seconds. The
 * headline comes on its own and holds for a moment, the way someone telling
 * you about their year would pause after saying it. After that each slide spaces its lines by what the reader has just been
 * given: a short line or a row of posters is taken in at a glance and the next
 * follows soon after; a sentence, a quote or someone's credits get time to be
 * read first. Like things in a run (trophies, hands of posters) come a little
 * apart, so they read as a list being gone through, not a block.
 *
 * Every slide's last line starts in by about six seconds, leaving time to read
 * it before the deck moves on when it plays itself.
 */
export const beat = (step: number): number =>
    step <= 1
        ? HEADLINE_AT + Math.max(0, step) * (FOLLOW_AT - HEADLINE_AT)
        : FOLLOW_AT + (step - 1) * STEP_S;

/**
 * Steps for a slide's lines in order, starting at `from`: each comes `after`
 * steps behind the one before it, `after` being how long that one takes to
 * read. A line that isn't shown takes no time, so the next takes its place.
 */
export const inTurn = (lines: { shown: boolean; after: number }[], from = 1): number[] => {
    let at = from;
    return lines.map(({ shown, after }) => {
        const step = at;
        if (shown) at += after;
        return step;
    });
};

/**
 * Steps for people each followed by their things one at a time, such as an
 * actor and then each of our films they were in: the person, then each thing
 * `every` steps after the last, then the next person `next` steps after their
 * last thing has come in. `counts` is how many things each person has.
 */
export const oneByOne = (
    counts: number[],
    { every = 1, next = 1.2, from = 1 }: { every?: number; next?: number; from?: number } = {}
): { people: { at: number; things: number[] }[]; last: number } => {
    let at = from;
    let last = from;
    const people = counts.map((count) => {
        const things = Array.from({ length: count }, (_, j) => at + every * (j + 1));
        const person = { at, things };
        last = things[things.length - 1] ?? at;
        at = last + next;
        return person;
    });
    return { people, last };
};

/** The faces slide: each face, then the films they were on, one at a time. */
export const faceSteps = (creditCounts: number[]) =>
    oneByOne(creditCounts, { every: 1, next: 1.2 });

/**
 * The returning slide: each person with this year's credits, then their
 * earlier ones once this year's have been read, so "before" lands as a reveal.
 */
export const returningSteps = (people: number) =>
    oneByOne(
        Array.from({ length: people }, () => 1),
        { every: 2.2, next: 1.3 }
    );

/**
 * The off-the-docket slide: each member's count close behind the last, like a
 * roll being called; then the film most of us saw, its poster first, then who
 * saw it, then its stills; then the other shared films one after another.
 */
export const offDocketSteps = (members: number, hasLead: boolean, others: number) => {
    const tally = Array.from({ length: members }, (_, i) => 1 + i * 0.35);
    const tallyEnd = tally[tally.length - 1] ?? 1;
    const leadAt = tallyEnd + 1.4;
    const lead = { at: leadAt, words: leadAt + 0.6, still: leadAt + 1.2 };
    const othersAt = hasLead ? lead.still + 1.6 : leadAt;
    const rest = Array.from({ length: others }, (_, i) => othersAt + i * 0.45);
    const last = rest[rest.length - 1] ?? (hasLead ? lead.still : tallyEnd);
    return { tally, lead, others: rest, last };
};

/** Time to read a slide's last line once it starts to come in, in seconds. */
const READ_S = 5;

/**
 * How long the deck should hold a slide whose last line comes in at `step`
 * when it plays itself, in ms: long enough to read that line. The deck never
 * holds a slide for less than its usual time.
 */
export const holdFor = (step: number): number => Math.round((beat(step) + READ_S) * 1000);

/**
 * The slides' easing for anything settling into place: it slows gently all the
 * way in, rather than darting most of the way at once and creeping the rest.
 */
export const SETTLE = [0.33, 1, 0.68, 1] as const;

/** How long a line takes to come in, in seconds. */
export const ARRIVE_S = 1.1;

/**
 * Rising `px` pixels into place over `duration` seconds from `delay`, written as
 * a whole `transform` rather than Motion's `y` so the browser runs it on the
 * compositor: what's rising (a line of type, a row of posters) is drawn once
 * and glides, rather than being repainted every frame on the main thread,
 * where posters went coarse and jittery on the way up and everything stalled
 * while a slide was being built. Ends at `none`, so nothing is left a
 * containing block or a layer of its own once it's in. Reduced motion: just there.
 */
export const riseInto = (px: number) =>
    prefersReducedMotion()
        ? ({ initial: false, animate: { opacity: 1 } } as const)
        : ({
              initial: { opacity: 0, transform: `translateY(${px}px)` },
              animate: {
                  opacity: 1,
                  transform: 'translateY(0px)',
                  transitionEnd: { transform: 'none' },
              },
          } as const);

/**
 * How a slide's line comes in at `step`: it fades up from just below where it
 * sits, a small drift rather than a flourish. The fade runs evenly from start
 * to finish so nothing pops; the drift settles under it. For a motion element
 * of any kind, so a list's own items can come in one by one; {@link Reveal}
 * wraps the rest.
 */
export const revealMotion = (step: number) =>
    ({
        ...riseInto(14),
        transition: {
            delay: beat(step),
            opacity: { duration: ARRIVE_S - 0.1, delay: beat(step), ease: [0.4, 0, 0.2, 1] },
            transform: { duration: ARRIVE_S, delay: beat(step), ease: SETTLE },
        },
    }) as const;

/** Whole hours, for a sentence. */
export const hoursOf = (minutes: number): number => Math.round(minutes / 60);

/**
 * The ring around a member's face. Every member wears the same one: the
 * retrospective keeps colour for the copper accent rather than coding people.
 */
export const FACE_RING = 'rgba(242,245,248,0.35)';

/** The day a review was written, for the reader: "October 30, 2026". Local, as the wall dates instants. */
export const writtenOn = (iso: string): string =>
    new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

export const retrospectivePath = (year: number, member?: string): string =>
    member ? `/retrospective/${year}/${memberSlug(member)}` : `/retrospective/${year}`;

/**
 * How wide a calendar's posters may be, by its fullest month's count: the
 * fuller the fullest month, the narrower every poster, so the tallest stack
 * still sits comfortably on a phone or a laptop. A poster otherwise fills its
 * month's column.
 */
export const calendarPosterWidth = (densest: number): string =>
    densest >= 4 ? 'max-w-8' : densest === 3 ? 'max-w-9' : 'max-w-11';

/** How long a calendar's year takes to play across, January to December, in seconds. */
const YEAR_SWEEP_S = 1.4;
/** The least time between two posters landing, so nights close together still read as two. */
const LANDING_GAP_S = 0.08;

/**
 * When each of a calendar's posters lands, by film, in seconds: the year plays
 * across from `start`, and each poster comes at its own night's place in it, so
 * the months fill in the order the films were watched rather than all at once.
 */
export const calendarLandings = (
    films: { imdbID: string; parsedWatchDate: Date }[],
    start: number
): Map<string, number> => {
    const sorted = [...films].sort(
        (a, b) => a.parsedWatchDate.getTime() - b.parsedWatchDate.getTime()
    );
    const landings = new Map<string, number>();
    let previous = -Infinity;
    for (const film of sorted) {
        const date = film.parsedWatchDate;
        const year = date.getUTCFullYear();
        const yearStart = Date.UTC(year, 0, 1);
        const through = (date.getTime() - yearStart) / (Date.UTC(year + 1, 0, 1) - yearStart);
        const at = Math.max(start + through * YEAR_SWEEP_S, previous + LANDING_GAP_S);
        landings.set(film.imdbID, at);
        previous = at;
    }
    return landings;
};

/**
 * A calendar poster landing on its month's stack at `delay`: it drops a little
 * from above, so it never passes over the poster it lands on, and grows from
 * its foot to full size, settling with the smallest give. Its fade is quick and
 * even, so it's there by the time it lands. Reduced motion: just there.
 */
export const landOnStack = (delay: number) =>
    prefersReducedMotion()
        ? ({ initial: false, animate: { opacity: 1 } } as const)
        : ({
              style: { transformOrigin: '50% 100%' },
              initial: { opacity: 0, transform: 'translateY(-10px) scale(0.86)' },
              animate: {
                  opacity: 1,
                  transform: 'translateY(0px) scale(1)',
                  transitionEnd: { transform: 'none' },
              },
              transition: {
                  opacity: { duration: 0.3, delay, ease: 'linear' },
                  transform: { duration: 0.55, delay, ease: [0.3, 1.35, 0.55, 1] },
              },
          } as const);

/**
 * This year's club films against the years before, in one sentence: a first
 * year, a most-in-years, a change from last year. A year still running is never
 * "down" — it has the rest of its months to go.
 */
export const yearOnYear = (
    history: { year: number; withClub: number }[],
    inProgress: boolean
): string | null => {
    if (!history.length) return null;
    const { year, withClub: now } = history[history.length - 1];
    const before = history.slice(0, -1);
    if (!before.length) return 'Your first year with the club.';
    // Their last year with films, which needn't be the one before: a year
    // they missed isn't in the history.
    const { year: lastYear, withClub: last } = before[before.length - 1];
    if (now > last) {
        // A most-since only means something with a few years behind it; two
        // years back is just "up from last year" said grandly.
        const since = [...before].reverse().find((h) => h.withClub >= now);
        if (!since && before.length > 1) return 'Your most in any year with the club.';
        if (since && since.year < year - 2) return `Your most since ${since.year}.`;
        return `Up from ${last} in ${lastYear}.`;
    }
    if (now === last) return `The same as in ${lastYear}.`;
    return inProgress
        ? `${numberWord(last - now)} more to match ${lastYear}.`.replace(/^./, (c) =>
              c.toUpperCase()
          )
        : `Down from ${last} in ${lastYear}.`;
};

/**
 * Whether the year's standout is its score, which the count slide then keeps
 * quiet about, so as not to give it away.
 */
export const isScoreStandout = (standout: Standout<string> | null): boolean =>
    standout?.kind === 'highest-score' || standout?.kind === 'lowest-score';

/** What a film from each country is called, where the club has met one or may. */
const DEMONYMS: Record<string, string> = {
    Argentina: 'Argentine',
    Australia: 'Australian',
    Austria: 'Austrian',
    Belgium: 'Belgian',
    Brazil: 'Brazilian',
    Canada: 'Canadian',
    China: 'Chinese',
    Czechoslovakia: 'Czechoslovak',
    Denmark: 'Danish',
    'East Germany': 'East German',
    Egypt: 'Egyptian',
    Finland: 'Finnish',
    France: 'French',
    Germany: 'German',
    Greece: 'Greek',
    'Hong Kong': 'Hong Kong',
    Hungary: 'Hungarian',
    India: 'Indian',
    Iran: 'Iranian',
    Ireland: 'Irish',
    Israel: 'Israeli',
    Italy: 'Italian',
    Japan: 'Japanese',
    Mexico: 'Mexican',
    Netherlands: 'Dutch',
    Norway: 'Norwegian',
    Poland: 'Polish',
    Portugal: 'Portuguese',
    Romania: 'Romanian',
    Senegal: 'Senegalese',
    'South Korea': 'South Korean',
    'Soviet Union': 'Soviet',
    Spain: 'Spanish',
    Sweden: 'Swedish',
    Switzerland: 'Swiss',
    Taiwan: 'Taiwanese',
    Turkey: 'Turkish',
    'United Kingdom': 'British',
    'United States': 'American',
    'West Germany': 'West German',
    Yugoslavia: 'Yugoslav',
};

/** "an American film", "a French film", or "a film from Bhutan" for one without a name here. */
export const filmFrom = (country: string): string => {
    const demonym = DEMONYMS[country];
    if (!demonym) return `a film from ${country}`;
    return withArticle(`${demonym} film`);
};

/** What a film of each genre is called, as OMDb names the genres; "a horror film" otherwise. */
const GENRE_NOUNS: Record<string, string> = {
    Adventure: 'adventure',
    Animation: 'animated film',
    Biography: 'biopic',
    Comedy: 'comedy',
    Documentary: 'documentary',
    Drama: 'drama',
    'Film-Noir': 'film noir',
    History: 'historical film',
    Musical: 'musical',
    Mystery: 'mystery',
    Romance: 'romance',
    'Sci-Fi': 'science-fiction film',
    Sport: 'sports film',
    Thriller: 'thriller',
    Western: 'western',
};

const withArticle = (noun: string): string => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;

/**
 * One kind of film, for a sentence: "an American film", "a film from the
 * 1960s", "a film noir", "a film in Japanese".
 */
export const filmOfKind = (
    category: 'country' | 'decade' | 'genre' | 'language',
    value: string
): string => {
    switch (category) {
        case 'country':
            return filmFrom(value);
        case 'decade':
            return `a film from the ${value}`;
        case 'genre':
            return withArticle(GENRE_NOUNS[value] ?? `${value.toLowerCase()} film`);
        case 'language':
            return `a film in ${value}`;
    }
};

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
export const ordinal = (n: number): string => {
    const teens = n % 100 >= 11 && n % 100 <= 13;
    return `${n}${teens ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
};

/**
 * Where a favourite sits among every score they've given the club: "Your
 * joint 2nd-highest of the 38 scores you’ve given the club."
 */
export const placeLine = ({ place, tied, of }: { place: number; tied: number; of: number }) =>
    `Your ${tied ? 'joint ' : ''}${place === 1 ? 'highest' : `${ordinal(place)}-highest`} ` +
    `of the ${of} scores you’ve given the club.`;

/** "1.5" stays, "7.0" reads "7". */
export const formatScore = (score: number): string =>
    Number.isInteger(score) ? String(score) : score.toFixed(1);

export const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

/**
 * The end of each sentence: its stop, and any closing quote or bracket after
 * it, where whitespace or the end of the text follows. A point inside a
 * number ("7.5") isn't one.
 */
const SENTENCE_END = /[.!?…]+[)"'”’\]]*(?=\s|$)/g;

/**
 * Whole sentences have to make up at least this share of the limit to be
 * quoted on their own: "Wow." isn't a quote of a long review.
 */
const SENTENCES_AT_LEAST = 0.35;

/**
 * A review cut to a length a slide can carry: as many whole sentences as fit,
 * so a quote ends where its writer ended a thought. Only when that would leave
 * too little (a long first sentence, or a short one before a long one) is it
 * cut at a word, with an ellipsis.
 */
export const excerpt = (text: string, limit = 280): string => {
    const flat = text.replace(/\s+/g, ' ').trim();
    if (flat.length <= limit) return flat;
    const ends = [...flat.matchAll(SENTENCE_END)].map((m) => m.index + m[0].length);
    const fits = ends.filter((end) => end <= limit).pop();
    if (fits !== undefined && fits >= limit * SENTENCES_AT_LEAST) return flat.slice(0, fits);
    const cut = flat.slice(0, limit);
    return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\-–—]+$/, '')}…`;
};

/**
 * The words on a slide that take reading, from its text: anything with two
 * letters or more. A chart's axis ("J", "’20", "6.5") is taken in at a
 * glance, and a figure is the headline's job.
 */
export const countWords = (text: string): number =>
    text.split(/\s+/).filter((token) => /\p{L}.*\p{L}/u.test(token)).length;

/** Reading pace on a slide, in words a second: unhurried, for prose on a picture. */
const READ_WPS = 4;
/** Once a slide is in and read, a moment with it, and its art, before the next. */
const LINGER_S = 2;
/** No slide goes by quicker than this, however little is on it. */
const HOLD_MIN_S = 6;
/** Nor slower: past this a reader who wants longer can hold the slide. */
const HOLD_MAX_S = 30;
/** When a slide's headline has finished coming in, and reading starts. */
const HEADLINE_IN_S = beat(0) + ARRIVE_S;

/**
 * How long the deck holds a slide when it plays itself, in ms: until the last
 * thing on it has come in or its words have been read, whichever is later,
 * and then a moment more. Reading starts with the headline, since the reader
 * reads the first lines while the rest arrive. `arrived` is when the last
 * line finished coming in, in seconds; `still` (reduced motion) has
 * everything there at once.
 */
export const readingHold = (arrived: number, words: number, still = false): number => {
    const read = (still ? 0 : HEADLINE_IN_S) + words / READ_WPS;
    const hold = Math.max(still ? 0 : arrived, read) + LINGER_S;
    return Math.round(Math.min(HOLD_MAX_S, Math.max(HOLD_MIN_S, hold)) * 1000);
};

/** "Andy", "Andy and Gabe", "Andy, Gabe and Joey". */
export const listNames = (names: string[]): string =>
    names.length <= 1
        ? (names[0] ?? '')
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A credited person's headshot from any of these films, if TMDb had one. */
export const headshotFor = (name: string, films: Film[]): string | null => {
    const key = name.trim().toLowerCase();
    for (const film of films) {
        const fromCast = film.cast?.find((c) => c.name?.trim().toLowerCase() === key)?.profileUrl;
        if (fromCast) return fromCast;
        const fromProfiles = film.personProfiles?.[key]?.profileUrl;
        if (fromProfiles) return fromProfiles;
    }
    return null;
};

/** "Director", "Director and Writer", "Actor, Writer and Editor". */
export const formatRoles = (roles: string[]): string => listNames(roles);

/** "Director", "Actor · as Irma Vep": the roles, and the part when they played one. */
export const formatCredit = ({
    roles,
    character,
}: {
    roles: string[];
    character?: string;
}): string => (character ? `${formatRoles(roles)} · as ${character}` : formatRoles(roles));

/**
 * The figures along the bottom of a member's closing poster: always the films,
 * then the average they gave and the trophies they won when there's anything
 * to say — a poster doesn't print a dash or a zero.
 */
export const posterFigures = (closing: {
    films: number;
    averageGiven: number | null;
    trophies: number;
}): { value: string; label: string }[] => [
    { value: String(closing.films), label: closing.films === 1 ? 'film' : 'films' },
    ...(closing.averageGiven === null
        ? []
        : [{ value: closing.averageGiven.toFixed(1), label: 'average' }]),
    ...(closing.trophies > 0
        ? [
              {
                  value: String(closing.trophies),
                  label: closing.trophies === 1 ? 'trophy' : 'trophies',
              },
          ]
        : []),
];

/** "criterion-club-2026-jacob.jpg": what a saved closing poster is called. */
export const posterFilename = (year: number, member: string): string =>
    `criterion-club-${year}-${memberSlug(member)}.jpg`;
