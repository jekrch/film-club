import type { TargetAndTransition } from 'framer-motion';
import type { Film } from '../../../types/film';
import { prefersReducedMotion } from '../../../utils/motion';
import { memberSlug } from '../../../types/watched';
import type { FantasyRoster, RepeatPerson, Standout } from '../../../utils/retrospectiveUtils';
import { getPersonProfileByName } from '../../../utils/personUtils';
import { isImageSource } from '../../../utils/imageUrl';
import { FILM_AGE } from '../../../config/retrospective';
import type { TeamStripArt } from '../posterImage';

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
 * The step whose {@link beat} falls at `seconds`, for a line timed to something
 * on a clock of its own. Only for moments after the first line's beat.
 */
export const stepAt = (seconds: number): number => 1 + (seconds - FOLLOW_AT) / STEP_S;

/** How long a poster dealt into a hand takes to come to rest, in seconds. */
export const DEAL_S = 0.85;
/** How long a card dealt in its candy wrapper takes to unwrap: wobble, tear, and drop. */
export const TURN_S = 0.85;
/** The extra wait before the best card turns. */
const BEST_PAUSE_S = 0.4;

/** When the last of a hand of `count` posters, dealt from `step`, has come to rest. */
export const dealtBy = (count: number, step: number, dealEvery: number): number =>
    beat(step + Math.max(0, count - 1) * dealEvery) + DEAL_S;

/**
 * When each card of a hand dealt wrapped is unwrapped, in the hand's order, in
 * seconds: one every `every` from `from`, left to right, but the best of them
 * (`best`, one flag a card) saved to the end, after a pause of their own.
 */
export const turnTimes = (best: boolean[], from: number, every: number): number[] => {
    const times = best.map(() => from);
    const order = best.map((_, i) => i).sort((a, b) => Number(best[a]) - Number(best[b]));
    let at = from;
    order.forEach((card, n) => {
        if (best[card] && n > 0 && !best[order[n - 1]]) at += BEST_PAUSE_S;
        times[card] = at;
        at += every;
    });
    return times;
};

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

/** Posters shown for the first person, and for each after; the rest are a count. */
const LEAD_POSTERS = 5;
const POSTERS = 4;

/** The posters a person shows, before the "+2" for the rest. */
export const shownFilms = (person: RepeatPerson, lead: boolean): number =>
    Math.min(person.films.length, lead ? LEAD_POSTERS : POSTERS);

/**
 * When each person on a member's people slide and each of their posters
 * comes in, at the club's faces' pace, then the verdict line under them. The
 * deck holds the slide until the last.
 */
export const peopleSteps = (people: RepeatPerson[]) => {
    const steps = faceSteps(people.map((person, i) => shownFilms(person, i === 0)));
    // The line weighing them against the member's log, once everyone's in.
    const verdict = steps.last + 1.4;
    return { people: steps.people, verdict, last: verdict };
};

/** Where a headshot comes from: their film's credits, failing that the club's index. */
export const headshotOf = (person: RepeatPerson): string | null =>
    person.profileUrl ?? getPersonProfileByName(person.name)?.profileUrl ?? null;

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
 * The deck's motions, by what they're for. A slide takes its durations and
 * eases from here rather than making up its own, so the whole deck moves as one
 * thing. Set pieces with a timeline of their own (the welcome face's roll, a
 * guest peeking over a ledge, the pod clocks) keep theirs.
 */
export const MOTION = {
    /** Captions, labels and small marks coming up where they are: quick and even. */
    whisper: { duration: 0.6, ease: 'easeInOut' },
    /** A line, or anything that reads like one, settling into place. */
    settle: { duration: ARRIVE_S, ease: SETTLE },
    /** Headlines, posters and faces: fast off the mark, with a long soft landing. */
    land: { duration: 0.95, ease: [0.22, 1, 0.36, 1] },
    /** On the way out. */
    leave: { duration: 0.22, ease: [0.4, 0, 1, 1] },
} as const;

/** For anything that answers the reader's hand: quick, and without bounce. */
export const SPRING = { type: 'spring', visualDuration: 0.32, bounce: 0 } as const;

/**
 * Rising `px` pixels into place over `duration` seconds from `delay`, written as
 * a whole `transform` rather than Motion's `y` so the browser runs it on the
 * compositor: what's rising (a line of type, a row of posters) is drawn once
 * and glides, rather than being repainted every frame on the main thread,
 * where posters went coarse and jittery on the way up and everything stalled
 * while a slide was being built. Ends at `none`, so nothing is left a
 * containing block or a layer of its own once it's in. Still (a settled slide,
 * or reduced motion; see `useStill`): just there.
 */
export const riseInto = (px: number, still = prefersReducedMotion()) =>
    still
        ? ({ initial: false, animate: { opacity: 1 } } as const)
        : ({
              initial: { opacity: 0, transform: `translateY(${px}px)` },
              animate: {
                  opacity: 1,
                  transform: 'translateY(0px)',
                  transitionEnd: { transform: 'none' },
              },
          } as const);

/** How much later the headline leaves than the lines under it, in seconds. */
const HEADLINE_LEAVES_AFTER_S = 0.12;

/**
 * How a slide's line leaves when the deck moves on: the lines go in reverse
 * of how they came, the last in first out and the headline last of all, each
 * lifting a few pixels as it fades, so a slide is put away rather than wiped.
 * The whole of it is over in about a third of a second. Keyframed from a
 * stated start, since a line that has come in has no transform to leave from.
 * Reduced motion: none, and the deck cuts.
 */
export const leaveMotion = (step: number): { exit?: TargetAndTransition } =>
    prefersReducedMotion()
        ? {}
        : {
              exit: {
                  opacity: 0,
                  transform: ['translateY(0px)', 'translateY(-6px)'],
                  transition: {
                      ...MOTION.leave,
                      delay: Math.max(0, HEADLINE_LEAVES_AFTER_S - Math.max(0, step) * 0.05),
                  },
              },
          };

/**
 * How a slide's line comes in at `step`: it fades up from just below where it
 * sits, a small drift rather than a flourish. The fade runs evenly from start
 * to finish so nothing pops; the drift settles under it. For a motion element
 * of any kind, so a list's own items can come in one by one; {@link Reveal}
 * wraps the rest. On a settled slide it's simply there; it leaves the same
 * way either way (see {@link leaveMotion}).
 */
export const revealMotion = (step: number, settled = false) =>
    ({
        ...riseInto(14, settled || prefersReducedMotion()),
        ...leaveMotion(step),
        transition: {
            delay: beat(step),
            opacity: { duration: ARRIVE_S - 0.1, delay: beat(step), ease: [0.4, 0, 0.2, 1] },
            transform: { ...MOTION.settle, delay: beat(step) },
        },
    }) as const;

/**
 * How long a column takes to grow, in seconds: the supporting ones quickly,
 * the one the chart is about slowly enough to watch.
 */
const COLUMN_S = 0.55;
const LEAD_COLUMN_S = 0.95;
/** Between one supporting column and the next, in seconds. */
const COLUMN_EVERY_S = 0.07;
/** The pause before the lead column, once the others are up. */
const LEAD_PAUSE_S = 0.3;

/** When a column grows and for how long, in seconds, and whether it leads. */
export interface ColumnTiming {
    at: number;
    duration: number;
    lead: boolean;
}

/**
 * The order a row of columns builds in, from `start`: the others first, quickly
 * and in order, then, after a pause, the one the chart is about (`lead`,
 * by index), on its own. Without a lead they simply come in order. `end` is
 * when the last has landed.
 */
export const columnBuild = (
    count: number,
    lead: number | null,
    start: number
): { columns: ColumnTiming[]; end: number } => {
    let at = start;
    const columns: ColumnTiming[] = Array.from({ length: count }, () => ({
        at: 0,
        duration: COLUMN_S,
        lead: false,
    }));
    columns.forEach((column, i) => {
        if (i === lead) return;
        column.at = at;
        at += COLUMN_EVERY_S;
    });
    let end = count > 0 ? at - COLUMN_EVERY_S + COLUMN_S : start;
    if (lead !== null && lead >= 0 && lead < count) {
        const leadAt = count > 1 ? end + LEAD_PAUSE_S : start;
        columns[lead] = { at: leadAt, duration: LEAD_COLUMN_S, lead: true };
        end = leadAt + LEAD_COLUMN_S;
    }
    return { columns, end };
};

/**
 * A column growing up from its foot at its {@link ColumnTiming}: the lead one
 * overshoots a touch and settles back, as if it had been pushed up past its
 * mark. A whole `transform`, for the compositor; the column's own style sets
 * its origin at its foot. Still: just there.
 */
export const growColumn = (
    { at, duration, lead }: ColumnTiming,
    still: boolean
): { initial: false } | { initial: TargetAndTransition; animate: TargetAndTransition } =>
    still
        ? { initial: false }
        : {
              initial: { transform: 'scaleY(0)' },
              animate: {
                  transform: lead
                      ? ['scaleY(0)', 'scaleY(1.07)', 'scaleY(1)']
                      : ['scaleY(0)', 'scaleY(1)'],
                  transitionEnd: { transform: 'none' },
                  transition: lead
                      ? { duration, delay: at, times: [0, 0.72, 1], ease: [SETTLE, 'easeInOut'] }
                      : { duration, delay: at, ease: SETTLE },
              },
          };

/** A column's figure: there once its column has all but landed. */
export const columnLabel = ({ at, duration }: ColumnTiming, still: boolean) =>
    still
        ? ({ initial: false } as const)
        : ({
              initial: { opacity: 0 },
              animate: { opacity: 1 },
              transition: {
                  duration: 0.35,
                  delay: at + duration * 0.75,
                  ease: 'easeOut',
              },
          } as const);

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

/**
 * How long a calendar's year takes to play across, January to December, in
 * seconds: slow enough to follow the posters landing month by month.
 */
export const YEAR_SWEEP_S = 2.2;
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
 * from above, so it never passes over the poster it lands on, tipped a few
 * degrees (`tilt`, either way) as if dropped by hand, and grows from its foot
 * to full size, straightening and settling with the smallest give. Its fade is
 * quick and even, so it's there by the time it lands. Still: just there.
 */
export const landOnStack = (delay: number, still = prefersReducedMotion(), tilt = 0) =>
    still
        ? ({ initial: false, animate: { opacity: 1 } } as const)
        : ({
              style: { transformOrigin: '50% 100%' },
              initial: {
                  opacity: 0,
                  transform: `translateY(-12px) rotate(${tilt}deg) scale(0.86)`,
              },
              animate: {
                  opacity: 1,
                  transform: 'translateY(0px) rotate(0deg) scale(1)',
                  transitionEnd: { transform: 'none' },
              },
              transition: {
                  opacity: { duration: 0.3, delay, ease: 'linear' },
                  transform: { duration: 0.6, delay, ease: [0.3, 1.35, 0.55, 1] },
              },
          } as const);

/** Which way, and how far, the `i`th poster on a calendar is tipped as it drops, in degrees. */
export const dropTilt = (i: number): number => [-4, 3, -2.5, 4.5, -3.5, 2][i % 6];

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

/** The faces of a member's closing card: the one-sheet, their film age, their character. */
export type PosterFaceKind = 'sheet' | 'age' | 'character' | 'team';

/** What each face is called on the pills that switch between them. */
export const FACE_LABELS: Record<PosterFaceKind, string> = {
    sheet: 'Poster',
    age: 'Film age',
    character: 'Character',
    team: 'Team',
};

/** What each face adds to a saved poster's name. */
const FACE_FILES: Record<PosterFaceKind, string> = {
    sheet: '',
    age: '-film-age',
    character: '-character',
    team: '-team',
};

/**
 * "criterion-club-2026-jacob.jpg": what a saved closing poster is called;
 * its other faces add what they show, "…-jacob-film-age.jpg".
 */
export const posterFilename = (
    year: number,
    member: string,
    face: PosterFaceKind = 'sheet'
): string => `criterion-club-${year}-${memberSlug(member)}${FACE_FILES[face]}.jpg`;

/**
 * Where a film age came from, in a line of small print under it: every film
 * they'd scored high enough, in the report's year and all the years before.
 */
export const ageBasis = (age: { films: number; through: number }): string =>
    `From all ${age.films} films you’ve scored ${FILM_AGE.liked} or more, in ${age.through} and every year before`;

/**
 * What's said of the actor nearest a film age, after their name: "is your
 * film age today" in the year still going, "was your film age in 2025" of one
 * gone by, or their own age when it isn't the film age ("is 50 today").
 */
export const twinAgeLine = (
    twin: { age: number },
    age: number,
    through: number,
    thisYear = new Date().getFullYear()
): string => {
    const what = twin.age === age ? 'your film age' : String(twin.age);
    return through >= thisYear ? `is ${what} today` : `was ${what} in ${through}`;
};

/**
 * What goes before the actor's name on the closing card: "As old as", or how
 * far the film age is from theirs, "A year younger than", "3 years older than".
 */
export const twinLead = (twinAge: number, age: number): string => {
    const gap = Math.abs(age - twinAge);
    if (!gap) return 'As old as';
    return `${gap === 1 ? 'A year' : `${gap} years`} ${age < twinAge ? 'younger' : 'older'} than`;
};

/**
 * The mask an age twin's faded face wears, on the slide and the closing card:
 * solid at its heart, gone by its edge, as `drawFadedFace` fades it on the
 * saved image.
 */
export const TWIN_FADE =
    'radial-gradient(closest-side, #000 0%, rgba(0,0,0,0.8) 45%, transparent 100%)';

/** An age twin's headshot at the size the closing card fades it in at: TMDb's larger cut. */
export const twinPortrait = (twin: { profileUrl: string | null }): string | null =>
    twin.profileUrl?.replace('/w185/', '/w342/') ?? null;

/** The caption over a film age's shelf of covers. */
export const ageShelfLabel = (through: number): string => `Your highest scores through ${through}`;

/** The key the deck carries a film's poster between slides by. */
export const posterHandoff = (title: string): string => `poster:${title}`;
/** The key the deck carries a member's face between slides, and to the bar, by. */
export const faceHandoff = (name: string): string => `face:${name.toLowerCase()}`;

/**
 * The roster slide: it opens on what we did with their favourites, on its
 * own (its first line at step 0, how it ends at `draft`), which goes to make
 * way for "Meet the…" at `meet`, the lights looking for them, and a breath
 * before the team's name rises at `name`, like a team announced over the PA.
 * Then
 * the picks cut into the team photo one after another, like names called at
 * a draft, then the roster read down, then the coach, if they have one: the
 * punch line, so it waits until the roster has landed and sat a moment in
 * silence.
 */
export const rosterSteps = (picks: number, coached = false) => {
    // Each line of the build-up gets time to be read before the next.
    const draft = 1.5;
    const meet = draft + 4;
    // The dots after "Meet the" and the lights' sweep across the slide: a drumroll.
    const name = meet + 2.4;
    const stats = name + 0.7;
    const slicesFrom = stats + 0.3;
    const slices = Array.from({ length: picks }, (_, i) => slicesFrom + i * 0.42);
    // After the last has landed and the light has crossed the photo.
    const rowsFrom = (slices[slices.length - 1] ?? slicesFrom) + 1.6;
    const rows = Array.from({ length: picks }, (_, i) => rowsFrom + i * 0.15);
    const lastRow = rows[rows.length - 1] ?? rowsFrom;
    // The last row takes ARRIVE_S to land; this leaves most of a second of stillness after it.
    const coach = coached ? lastRow + 2.5 : null;
    return { draft, meet, name, stats, slices, rows, coach, last: coach ?? lastRow };
};

/**
 * A team photo's strips, one a pick: the still that is them first, then their
 * film's, with where their face is in theirs.
 */
export const rosterStrips = (roster: FantasyRoster): TeamStripArt[] =>
    roster.picks.map(({ character }) => ({
        stills: [...new Set([character.still, ...character.film.stills])].filter(isImageSource),
        focus:
            character.still && character.focus
                ? { still: character.still, ...character.focus }
                : undefined,
    }));
