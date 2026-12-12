import {
    AGE_TWIN_STARS,
    CHARACTER_FILMS,
    CLUB_YEARS,
    DEFAULT_WELCOME,
    FEATURED_CLUB_REVIEWS,
    FILM_AGE,
    FILM_LEADS,
    PLAYING_THEMSELVES,
    WORDS_NEVER_FIRST,
    WELCOMES,
    type AgeTwinStar,
    type FeaturedReview,
} from '../config/retrospective';
import { findFilmSummary } from '../api/filmSummaries';
import { fantasyTeam, generatedTeam, type TeamNaming } from './fantasyTeam';
import type { ClubRating, Film } from '../types/film';
import type { FilmListDefinition, ListCastMember, ListFilmSummary } from '../types/list';
import {
    clubThreadId,
    listThreadId,
    logThreadId,
    reviewThreadId,
    type ReactionKey,
    type ResponsesFile,
} from '../types/responses';
import { capitalizeUserName, type TeamMember } from '../types/team';
import type { Trophy } from '../types/trophy';
import type { WatchedEntry, WatchedLog } from '../types/watched';
import {
    categoryCounts,
    categoryValuesOf,
    decadeOf,
    listed,
    meetingIntervals,
    sortByWatchDate,
    type CategoryPoint,
    type FilmWithDate,
} from './almanacUtils';
import {
    getAllFilmCreditsForPerson,
    getFilmBackdrops,
    isPodFilm,
    parseWatchDate,
} from './filmUtils';
import { getPersonDates, type PersonDates } from './personDates';
import { addedLate } from './ratingUtils';
import { calculateMemberStats, parseRuntime } from './statUtils';
import { getClubTrophies, groupByRecipient, groupTrophies, type MemberTrophy } from './trophyUtils';

/**
 * The retrospective: one year of the club, and of each member, as plain data.
 *
 * Every figure is computed from files the site already has, and wherever an
 * existing util computes a figure it is called here with the year's films
 * rather than reimplemented — so a number on a slide is the number the almanac
 * or the profile shows for the same films.
 *
 * **What counts in a year.** A club film counts in the year of its
 * `movieClubInfo.watchDate`; a log entry in the year of its own `watchDate`; a
 * site trophy, list or comment by when it was recorded. A sheet trophy has no
 * date but its film's. A reaction has no date at all, so it counts in the year
 * of what it was left on — the screening, the log entry, the review, the list.
 *
 * **The club/personal divide.** The sources keep `films` and `watched` apart,
 * and so do the outputs: a member's count is two figures, not a total with a
 * flag, and no log entry is ever handed to a function that takes `Film`. The
 * two meet only in a member's taste, through {@link TasteInput}, and their
 * people, through {@link FilmCredit}: both sources are mapped *into* those, the
 * same move `FrameSource` makes for art.
 *
 * **Empty is null.** Each field of a report is one slide, and a slide with
 * nothing to say for that year is null rather than a zero. The page renders the
 * non-null ones in order, so "omit empty slides" is a filter.
 */

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface RetrospectiveSources {
    /** `filmData`, unfiltered — the builders filter by year. */
    films: Film[];
    /** Every member's log, from `useWatchedLog(ALL_MEMBERS)`. */
    watched: WatchedLog;
    /** Summaries for logged films that aren't club films. */
    summaries: Record<string, ListFilmSummary>;
    /**
     * Whole summaries, cast and crew included, for the log films
     * {@link logFilmsForPeople} names. The bundled `summaries` are a slim
     * index without either, so the page fetches these; without them a log
     * film counts toward its directors and writers alone.
     */
    credits?: Record<string, ListFilmSummary>;
    /** `trophies.json`'s `films` map, live where the page has it. */
    trophies: Record<string, Trophy[]>;
    responses: ResponsesFile;
    lists: FilmListDefinition[];
    members: TeamMember[];
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

/** A club film with one member's score on it. */
export interface MemberScore {
    film: Film;
    score: number;
}

/** A logged film, resolved for display. Its own shape — never a `Film`. */
export interface LoggedFilm {
    /** The log's owner, in `club.json` casing. */
    member: string;
    entry: WatchedEntry;
    imdbID: string;
    /** Null when neither cache knows the film. */
    title: string | null;
    year: string | null;
    poster: string | null;
    runtime: string | null;
    genre: string | null;
    director: string | null;
    /** Scene art, from the summary cache or, for a club film, its own stills. */
    stills: string[];
    /** True when the id is also a club film, so the slide can link to its page. */
    isClubFilm: boolean;
    /** IMDb's rating out of ten, or null when neither cache has one. */
    imdbRating: number | null;
}

/**
 * A film on the "you and the world" slide: a club film or one off their log,
 * in the few fields the slide shows of either.
 */
export interface WorldFilm {
    imdbID: string;
    title: string;
    year: string | null;
    poster: string | null;
    stills: string[];
    /** True when it's a club film, so the slide can link to its page. */
    isClubFilm: boolean;
}

/**
 * A member's film age (see {@link filmAge}): the year they watched like
 * someone who came of age in, as an age.
 */
export interface FilmAge {
    age: number;
    /** The year they watched like someone who came of age in. */
    peakYear: number;
    /** The report's year: it came from every film scored in it and the years before. */
    through: number;
    /** How many films it came from. */
    films: number;
    /** The release years those films ran across. */
    span: { from: number; to: number };
    /** Their three highest scored of those films, highest first, with their scores. */
    shelf: { film: WorldFilm; score: number }[];
    /** Every one of those films, in the shelf's order: the shelf is its first three. */
    liked: { film: WorldFilm; score: number }[];
    /** A star their age, from the films they'd seen where there is one (see {@link ageTwin}). */
    twin: AgeTwin | null;
}

/**
 * An actor the same age as a member's film age, and the film they saw them
 * in, or, for a star they hadn't, the one the star is best known for.
 */
export interface AgeTwin {
    name: string;
    /** Their age: the film age itself, or the nearest anyone was when nobody was it. */
    age: number;
    profileUrl: string | null;
    film: Pick<WorldFilm, 'title' | 'year'>;
    /** True when it's a film the member scored. */
    seen: boolean;
}

/** A log film a member scored, with its cast, for {@link ageTwin}. */
export interface LoggedCast {
    film: WorldFilm;
    cast: ListCastMember[];
}

/** The lead of a member's favourite film, as their character for the year. */
export interface FilmCharacter {
    film: WorldFilm;
    /** The character's name, as the film has it. */
    name: string;
    /** Who played them. */
    actor: string | null;
    /** A line of theirs from the film, set by hand, when there is one. */
    quote: string | null;
    /** The still that is them, picked by hand; null to use the film's own. */
    still: string | null;
    /** Where their face is in that still, as fractions from its top left. */
    focus: { x: number; y: number } | null;
    /** True when the film was named for them (`CHARACTER_FILMS`) rather than their favourite. */
    chosen: boolean;
}

/** A member's fantasy team: every character of theirs so far, one a year. */
export interface FantasyRoster {
    /** Its name: the member's own, if they've named it, else the one it's given (see `fantasyTeam`). */
    team: string;
    /** The name it's given, from the first pick's film, whether or not it's the one it goes by. */
    generated: string;
    /** True when the member named it themselves (`teamName` on their profile). */
    custom: boolean;
    /** What the given name was made from; null when the film has no director to go on. */
    naming: TeamNaming | null;
    /** Earliest first: the order they were drafted in. */
    picks: RosterPick[];
    /** Their age twin (see {@link FilmAge}), on the sideline; null when they have none. */
    coach: AgeTwin | null;
}

/** One year's character on a member's fantasy team: drafted the year they were theirs. */
export interface RosterPick {
    year: number;
    /** Their film's place in the club's count, the nth film we screened: their jersey number. */
    number: number;
    /** False for a film not screened yet, numbered after all that have been. */
    screened: boolean;
    character: FilmCharacter;
    /** What the member scored the character's film, if they've scored it yet. */
    score: number | null;
}

/** A review, club or personal. */
export interface RetrospectiveReview {
    source: 'club' | 'log';
    member: string;
    imdbID: string;
    title: string;
    poster: string | null;
    blurb: string;
    words: number;
    score: number | null;
    threadId: string;
    reactions: number;
    /** Set only on a voice from the future ({@link FutureReview}): when it was written. */
    writtenAt?: string;
    /** The line to quote, when one was picked by hand; the slide quotes the opening otherwise. */
    excerpt?: string;
}

/**
 * A review written in a later year by someone who joined the club after this
 * one, on one of this year's films: quoted as a voice from the future.
 */
export interface FutureReview extends RetrospectiveReview {
    writtenAt: string;
}

/** Someone on more than one of a member's films in the year. */
export interface RepeatPerson {
    name: string;
    /** What they did on those films: `Director`, `Actor`, `Writer`, `Cinematographer`. */
    roles: PersonJob[];
    /** Films watched with the club, and on their own, each film once. */
    withClub: number;
    onOwn: number;
    /** Those films, in the order they watched them: club films first. */
    films: RepeatFilm[];
    /** The member's average score across those films; null with fewer than two scored. */
    average: number | null;
    /** TMDb headshot from one of those films, when any has one. */
    profileUrl: string | null;
}

/** One of a {@link RepeatPerson}'s films, and what they did on it. */
export interface RepeatFilm {
    film: WorldFilm;
    withClub: boolean;
    /** The member's score: their club score on a club film, else their log's latest. */
    score: number | null;
    roles: PersonJob[];
    /** Who they played, when they acted and the cast names the part. */
    character?: string;
}

export type PersonJob = 'Director' | 'Actor' | 'Writer' | 'Cinematographer';

/** One person's work on one film, as the film's credits list it. */
export interface Credit {
    film: Film;
    /** `Director`, `Actor`, `Cinematographer`… — every role they had on it. */
    roles: string[];
    /** Who they played, when they acted and the film's cast names the part. */
    character?: string;
}

export interface MonthCount {
    /** 0–11, earliest first: every month tied for the most. */
    months: number[];
    count: number;
}

export interface Tally {
    name: string;
    count: number;
}

/** What a reaction thread hangs from, so a slide can say what drew the reactions. */
export interface ThreadSubject {
    threadId: string;
    kind: 'club' | 'log' | 'review' | 'list';
    title: string;
    member: string | null;
    imdbID: string | null;
    listId: string | null;
}

/**
 * The ways a year can stand out from the others, in the order they're tried:
 * its score first, then how much we watched, then how far afield, then the
 * rest, so every year has a fair chance at something.
 */
export type StandoutKind =
    | 'highest-score'
    | 'lowest-score'
    | 'most-films'
    | 'most-hours'
    | 'most-countries'
    | 'most-languages'
    | 'least-english'
    | 'least-american'
    | 'oldest'
    | 'agreed'
    | 'divided'
    | 'newest'
    | 'longest'
    | 'most-months';

/**
 * The ways a member's year can stand out from their own other years with the
 * club. Never against another member, and never a repeat of the club's own
 * figures: a score is theirs, on any film they scored, and anything about the
 * films themselves (where they're from, how old, how long) is about their own
 * picks alone. How many films they saw is left to the count slide.
 */
export type MemberStandoutKind =
    | 'highest-score'
    | 'lowest-score'
    | 'most-countries'
    | 'most-languages'
    | 'least-english'
    | 'least-american'
    | 'oldest'
    | 'agreed'
    | 'divided'
    | 'newest'
    | 'longest'
    | 'picks-loved'
    | FavouriteKind;

/** The categories a member's best score on one kind of film can be told by. */
export type FavouriteCategory = 'country' | 'decade' | 'genre' | 'language';

/** "Your highest score ever for a French film": their best on one kind of film. */
export type FavouriteKind = `${FavouriteCategory}-favourite`;

/** A film behind one year's standout figure, with the scores a reader exploring it would want. */
export interface StandoutFilm {
    film: Film;
    /** The member's own score on it; always null on the club's slide. */
    score: number | null;
    /**
     * The members' average on it, those with the club that year; on a
     * member's slide, the rest of the room, without them.
     */
    room: number | null;
}

export interface Standout<K extends string = StandoutKind> {
    kind: K;
    /**
     * The figure in every year with one, earliest first, as the slide prints
     * it, and the films it was taken from, the most telling first: the slide
     * opens a year to show them.
     */
    years: { year: number; value: number; films: StandoutFilm[] }[];
    /**
     * The closest any other year came: the figure, and every year that reached
     * it. Null for a member's first of a kind of film, which no year came near.
     */
    next: { value: number; years: number[] } | null;
    /** For a share of the year's films: how many, out of how many. */
    share: { count: number; of: number } | null;
    /**
     * Years left out of an average of a member's picks for having only one
     * pick in them, which the slide owns up to in a footnote. Empty otherwise.
     */
    thin?: number[];
    /** The films that make the point, the most telling first, for the stills behind the slide. */
    films: Film[];
    /** For a record within one kind of film: what kind, such as the country it came from. */
    subject?: string;
}

export interface ClubRetrospective {
    year: number;
    /** The year isn't over yet; the slides say "so far". */
    inProgress: boolean;
    /** The year's club films, earliest first. For the cover's collage. */
    films: FilmWithDate[];

    count: {
        films: number;
        minutes: number;
        /** The year before's count, or null when the club watched nothing then. */
        previousYear: number | null;
        /**
         * The most films in a year since this year, when the count tops at
         * least the two years before: 'ever' for more than every earlier year.
         */
        mostSince: number | 'ever' | null;
        /**
         * The members' average score in each year up to this one that has
         * one, earliest first: the mean of each film's average, from those
         * with the club that year. Popcorn pods aren't in it.
         */
        averages: { year: number; average: number }[];
    } | null;

    calendar: {
        busiestMonth: MonthCount;
        /** The longest gap between two of the year's screenings. Null with one screening. */
        longestGap: { days: number; from: Film; to: Film } | null;
        first: Film;
        last: Film;
    } | null;

    /**
     * The one way the year stood out from every other year with club films:
     * the first of the standouts, in order, that it holds outright at the
     * precision the slide prints. Null when it holds none of them.
     */
    standout: Standout | null;

    places: {
        countries: CategoryPoint[];
        languages: CategoryPoint[];
        decades: CategoryPoint[];
        /** The mean release year of the films, rounded. */
        averageYear: number;
        oldest: Film;
        newest: Film;
        /** The same figures for the year before, or null when the club watched nothing then. */
        previousYear: {
            countries: number;
            /** Null when none of that year's films had a release year. */
            averageYear: number | null;
        } | null;
    } | null;

    /**
     * What each active member scored highest and lowest this year. Each member's
     * own taste, side by side — never a ranking of films or of the people who
     * picked them.
     */
    favourites:
        | {
              member: TeamMember;
              loved: MemberScore;
              /** Null when they scored only one film, or scored everything alike. */
              leastLoved: MemberScore | null;
          }[]
        | null;

    /**
     * The film the members loved most together, and least: averaged over the
     * members' own scores, so a guest's doesn't tip it. About the films — the
     * slide never says whose pick either was.
     */
    together: {
        loved: { film: Film; average: number };
        leastLoved: { film: Film; average: number } | null;
    } | null;

    /** Who picked what, in the order they were watched. No scores: a pick isn't a contest. */
    selections: { selector: string; films: Film[] }[] | null;

    /**
     * The year's popcorn pods: films we all happened to see in theaters, not
     * picks. Those we've met for, in watch order, and in the year still under
     * way, any we haven't yet. `firstYear` when no earlier year had one.
     */
    popcornPods: { watched: FilmWithDate[]; upcoming: Film[]; firstYear: boolean } | null;

    trophies: {
        total: number;
        mostGiven: { award: string; count: number };
        topRecipient: { recipient: string; count: number } | null;
        trophies: MemberTrophy[];
    } | null;

    offDocket: {
        entries: number;
        byMember: Tally[];
        /**
         * Films two or more members logged off the docket, counting anyone a
         * review says the owner watched it with. Most members first; among
         * those, the ones more of them logged themselves, then earliest
         * watched. At most {@link SHARED_FILMS_SHOWN}.
         */
        sharedFilms: {
            imdbID: string;
            title: string;
            poster: string | null;
            members: string[];
        }[];
    } | null;

    words: {
        count: number;
        club: number;
        log: number;
        /** Whether anyone logged anything this year; before the log existed, nobody had. */
        hadLogs: boolean;
        longest: RetrospectiveReview;
        mostReacted: RetrospectiveReview | null;
        /**
         * A few reviews to quote, spread as evenly across the voices as they
         * go, voices from the future among them (last, with `writtenAt` set).
         */
        highlights: RetrospectiveReview[];
        /**
         * Every voice from the future on the year's films ({@link futureVoices}).
         * Not in `count`, which is the year's own writing.
         */
        future: FutureReview[];
    } | null;

    reactions: {
        total: number;
        topReaction: { key: ReactionKey; count: number };
        topThread: { subject: ThreadSubject; count: number };
    } | null;

    /**
     * Repeat artists: people credited on two or more of the year's films, each
     * with what they did on every one (and who they played, for actors) — up
     * to three, the most-credited first.
     */
    faces: { name: string; credits: Credit[] }[] | null;

    /**
     * Who played themselves on the year's films, film by film in watch order:
     * the cast's "Self" credits, narrators' voices included but not archive
     * footage or uncredited appearances, and {@link PLAYING_THEMSELVES}.
     */
    themselves: { film: Film; names: string[] }[] | null;

    /**
     * People on this year's films whom the club had met before, on films from
     * earlier years: who they were then and who they are now. Up to three, not
     * repeating anyone in {@link faces}.
     */
    returning: { name: string; now: Credit[]; before: (Credit & { year: number })[] }[] | null;

    /**
     * Everyone with the club this year ({@link CLUB_YEARS}), past members
     * included: a year before someone joined leaves them out.
     */
    roster: TeamMember[];

    /** Those with a report of their own this year: current members on the roster. */
    reports: TeamMember[];

    /**
     * People off the roster who sat in on a screening — Greg, the intern. A
     * mention in passing; nothing else in the report counts them.
     */
    guests: { member: TeamMember; films: Film[] }[];

    /**
     * Whoever arrived this year ({@link WELCOMES}), a card each: the line that
     * greets them and the first club film they scored, when they scored one.
     */
    welcomes: { member: TeamMember; line: string; first: FilmWithDate | null }[] | null;
}

export interface MemberRetrospective {
    year: number;
    inProgress: boolean;
    member: TeamMember;
    /** What they saw this year, for the cover's collage. Two lists, never one. */
    films: { club: FilmWithDate[]; log: LoggedFilm[] };

    count: {
        withClub: number;
        onOwn: number;
        minutes: { withClub: number; onOwn: number };
        /**
         * Their club films in each year from their first through this one, gaps
         * included. Club films only: the log is too new to compare years by.
         */
        history: { year: number; withClub: number }[];
    };

    scores: {
        /** Club scores only; their log scores are {@link logAverage}. */
        average: number;
        count: number;
        /** One bar per whole point, 0 through 9; 6.5 counts toward 6. */
        distribution: { score: number; count: number }[];
        highest: MemberScore;
        /**
         * Where their favourite sits among every club score they've ever
         * given, later years' included: its place (1 for the top), how many
         * other scores share it, and how many there are. Null unless it's
         * near the top ({@link HIGHEST_PLACE_MAX}, and in the top quarter),
         * or when every score they've given is from this year, where it would
         * only say "favourite" over again.
         */
        highestPlace: { place: number; tied: number; of: number } | null;
        lowest: MemberScore | null;
        /** Average of the scores in their own log this year, and how many there were. */
        logAverage: number | null;
        logCount: number;
    } | null;

    /** Their selections this year, in the order they were watched. */
    picks: Film[] | null;

    /**
     * Their picks this year with the highest members' average of every pick
     * they've made, any year, later ones included, compared at the tenth the
     * slide prints. `tied` when any other pick, this year's or another's,
     * shares that average. Null for a year without one, or for a member with
     * fewer than {@link BEST_PICK_MIN_PICKS} scored picks or picks in only one
     * year.
     */
    bestPick: { films: Film[]; average: number; tied: boolean } | null;

    breakaway: { film: Film; score: number; othersAverage: number; divergence: number } | null;

    /**
     * The film they were most out of step with IMDb's voters on, from their
     * club scores and their log, IMDb's rating set on the club's scale of nine.
     * Members score below IMDb on most films, so how far out of step is
     * measured from their own usual gap that year: the slide shows either the
     * film they scored furthest above IMDb or the one furthest below,
     * whichever sat further from that usual. Never their favourite or the
     * breakaway's film, which have slides of their own. Null with fewer than {@link WORLD_MIN_FILMS} films
     * IMDb rated, or when no film cleared {@link WORLD_MIN_GAP} either way.
     */
    world: {
        film: WorldFilm;
        score: number;
        /** IMDb's rating, out of ten as IMDb gives it. */
        imdb: number;
        /** True when they scored it above IMDb, false when below. */
        warmer: boolean;
        /** Whether the score is their club score or one from their own log. */
        source: 'club' | 'log';
    } | null;

    /**
     * The one way this year stood out from their other years with the club:
     * the first of the member standouts, in order, that it holds outright at
     * the precision the slide prints. Scores come from every club film they
     * scored; everything else from their own picks.
     */
    standout: Standout<MemberStandoutKind> | null;

    log: {
        busiestMonth: MonthCount;
        /** Most consecutive Monday-to-Sunday weeks with at least one entry. */
        longestWeekStreak: number;
        first: LoggedFilm;
        last: LoggedFilm;
        /** Films on their log this year that no other member logged and the club never watched. */
        solo: number;
    } | null;

    taste: {
        genres: Tally[];
        decades: Tally[];
        /** From club films alone: a log film's summary has no country. */
        countries: Tally[];
    } | null;

    /**
     * The people on more than one of their films this year, club and logged
     * together: directors, then actors, then writers and cinematographers,
     * each person under the first of those they qualify for. Null with too
     * short a log ({@link PEOPLE_MIN_LOG}) or nobody twice.
     */
    people: {
        directors: RepeatPerson[];
        cast: RepeatPerson[];
        crew: RepeatPerson[];
        /** Their average across every score on their log this year, to measure each person against. */
        logAverage: number | null;
    } | null;

    words: {
        count: number;
        longest: RetrospectiveReview;
        mostReacted: RetrospectiveReview | null;
        highlights: RetrospectiveReview[];
        /** Whether anyone in the club logged anything this year; before the log existed, nobody had. */
        hadLogs: boolean;
    } | null;

    trophies: { received: MemberTrophy[]; given: MemberTrophy[] } | null;

    lists: FilmListDefinition[] | null;

    /**
     * Their film age and their character: a slide each before the closing
     * card, and a face each on it. Either is null when there's too little to
     * go on.
     */
    persona: {
        age: FilmAge | null;
        character: FilmCharacter | null;
        /**
         * Every character of theirs so far, this year's among them, earliest
         * first: a fantasy team drafted a year at a time. Null with fewer
         * than three, too few to make a team of.
         */
        roster: FantasyRoster | null;
    };

    /** The four figures on the closing card, each present for a club-only member. */
    closing: {
        films: number;
        averageGiven: number | null;
        favourite: MemberScore | null;
        trophies: number;
    };
}

// ---------------------------------------------------------------------------
// Dating
// ---------------------------------------------------------------------------

/** The year a club film was watched, or null when it hasn't been. */
export const clubYear = (film: Film): number | null =>
    parseWatchDate(film.movieClubInfo?.watchDate)?.getUTCFullYear() ?? null;

/** The year of a log entry's `YYYY-MM-DD` watch date. */
export const logYear = (entry: WatchedEntry): number | null => {
    const year = parseInt(entry.watchDate.slice(0, 4), 10);
    return Number.isNaN(year) ? null : year;
};

/**
 * The year of a recorded instant, for the reader. Local, as the wall dates
 * instants: a list made at 9pm on New Year's Eve in Minneapolis is last year's.
 */
const instantYear = (iso: string | null | undefined): number | null => {
    if (!iso) return null;
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getFullYear();
};

const clubFilmsIn = (films: Film[], year: number): FilmWithDate[] =>
    sortByWatchDate(films.filter((film) => clubYear(film) === year));

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const validScore = (score: number | null | undefined): score is number =>
    typeof score === 'number' && !Number.isNaN(score);

/**
 * How close, in points, a score sits to another's to count as alongside it:
 * a member whose score most of the room matched this closely was with the
 * group on that film, not apart from it.
 */
const WITH_THE_GROUP = 1;

const mean = (values: number[]): number | null =>
    values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;

const minutesOf = (runtimes: (string | null | undefined)[]): number =>
    runtimes.reduce((sum, runtime) => sum + (parseRuntime(runtime) ?? 0), 0);

/**
 * A member's club films per year, oldest first: each earlier year they saw
 * any, then `year` itself, even at zero, since it's the year being told.
 * Empty when they've never seen one.
 *
 * Only films watched with the club count. A score from before they joined
 * ({@link CLUB_YEARS}), or one added on the site well after the screening, is
 * a film caught up on later, and would grow bars for years they weren't there.
 */
const clubHistory = (
    films: Film[],
    name: string,
    year: number
): MemberRetrospective['count']['history'] => {
    const joined = CLUB_YEARS[name.toLowerCase()]?.joined ?? -Infinity;
    const counts = new Map<number, number>();
    films.forEach((film) => {
        const screening = parseWatchDate(film.movieClubInfo?.watchDate);
        const y = screening?.getUTCFullYear();
        if (!screening || y === undefined || y < joined || y > year) return;
        const scored = film.movieClubInfo?.clubRatings.some(
            (r) =>
                sameName(r.user, name) &&
                validScore(r.score) &&
                !addedLate(r.scoreAddedAt, screening)
        );
        if (scored) counts.set(y, (counts.get(y) ?? 0) + 1);
    });
    if (!counts.size) return [];
    if (!counts.has(year)) counts.set(year, 0);
    return [...counts.entries()]
        .sort(([a], [b]) => a - b)
        .map(([y, withClub]) => ({ year: y, withClub }));
};

/** Counts of each name, most first, ties alphabetical. */
const tally = (names: string[]): Tally[] => {
    const counts = new Map<string, number>();
    names.forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1));
    return [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

/** The months with the most dates in them, every one of them when they tie. */
export const busiestMonth = (months: number[]): MonthCount | null => {
    if (!months.length) return null;
    const counts = Array<number>(12).fill(0);
    months.forEach((month) => counts[month]++);
    const count = Math.max(...counts);
    return { months: counts.flatMap((c, month) => (c === count ? [month] : [])), count };
};

/** The `club.json` name for a rating's lowercase `user`, or the user capitalized. */
const displayName = (user: string, members: TeamMember[]): string =>
    members.find((m) => m.name.toLowerCase() === user.trim().toLowerCase())?.name ??
    capitalizeUserName(user);

const sameName = (a: string | null | undefined, b: string | null | undefined): boolean =>
    !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const isActive = (member: TeamMember): boolean =>
    typeof member.queue === 'number' && member.queue > 0;

/**
 * True when a member was with the club in `year`, by {@link CLUB_YEARS}. Anyone
 * without a year they left is a member only while they're on the queue.
 */
const inClubIn = (member: TeamMember, year: number): boolean => {
    const span = CLUB_YEARS[member.name.toLowerCase()] ?? {};
    if (span.left === undefined && !isActive(member)) return false;
    return year >= (span.joined ?? -Infinity) && year <= (span.left ?? Infinity);
};

/** A member's log, matched case-insensitively. */
const logOf = (watched: WatchedLog, member: string): WatchedEntry[] => {
    const key = Object.keys(watched).find((name) => sameName(name, member));
    return key === undefined ? [] : watched[key];
};

/**
 * One member's own scores on these films, highest first. The sort is stable, so
 * among equal scores the earlier screening comes first.
 */
const scoresBy = (films: Film[], name: string): MemberScore[] =>
    films
        .flatMap((film) => {
            const rating = film.movieClubInfo?.clubRatings.find((r) => sameName(r.user, name));
            return rating && validScore(rating.score) ? [{ film, score: rating.score }] : [];
        })
        .sort((a, b) => b.score - a.score);

/**
 * Their favourite, and their least favourite when it is actually lower.
 * Popcorn pods are outside the rotation and never count toward either.
 */
const lovedAndLeast = (
    all: MemberScore[]
): { loved: MemberScore; leastLoved: MemberScore | null } | null => {
    const scores = all.filter(({ film }) => !isPodFilm(film));
    if (!scores.length) return null;
    const last = scores[scores.length - 1];
    return { loved: scores[0], leastLoved: last.score < scores[0].score ? last : null };
};

/** IMDb's rating as a number out of ten, or null for none ("N/A", missing). */
const imdbOf = (rating: string | null | undefined): number | null => {
    const value = parseFloat(rating ?? '');
    return Number.isFinite(value) && value > 0 ? value : null;
};

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

// ---------------------------------------------------------------------------
// Logged films
// ---------------------------------------------------------------------------

/**
 * A log entry with what the caches know about its film. A club film's metadata
 * is read for display only, the same crossover `ResolvedWatchedEntry.clubFilm`
 * makes; the entry stays a log entry.
 */
const resolveLogged = (
    member: string,
    entry: WatchedEntry,
    sources: RetrospectiveSources,
    clubIndex: Map<string, Film>
): LoggedFilm => {
    const summary = findFilmSummary(entry.imdbID, sources.summaries);
    const club = clubIndex.get(entry.imdbID);
    return {
        member,
        entry,
        imdbID: entry.imdbID,
        title: summary?.title ?? club?.title ?? null,
        year: summary?.year ?? club?.year ?? null,
        poster: entry.posterImage || summary?.poster || club?.poster || null,
        runtime: summary?.runtime ?? club?.runtime ?? null,
        genre: summary?.genre ?? club?.genre ?? null,
        director: summary?.director ?? club?.director ?? null,
        stills: summary?.backdropImages ?? (club ? getFilmBackdrops(club) : []),
        isClubFilm: !!club,
        imdbRating: imdbOf(summary?.imdbRating ?? club?.imdbRating),
    };
};

/** Every member's entries in the year, resolved, earliest first. */
const loggedIn = (
    year: number,
    sources: RetrospectiveSources,
    clubIndex: Map<string, Film>
): LoggedFilm[] =>
    Object.entries(sources.watched)
        .flatMap(([owner, entries]) => {
            const member = displayName(owner, sources.members);
            return entries
                .filter((entry) => logYear(entry) === year)
                .map((entry) => resolveLogged(member, entry, sources, clubIndex));
        })
        .sort(
            (a, b) =>
                a.entry.watchDate.localeCompare(b.entry.watchDate) ||
                a.imdbID.localeCompare(b.imdbID)
        );

/** Whether any member logged anything in the year: false for the years before the log. */
const anyLoggedIn = (year: number, sources: RetrospectiveSources): boolean =>
    Object.values(sources.watched).some((entries) =>
        entries.some((entry) => logYear(entry) === year)
    );

/**
 * How many entries a year needs before it can be the first off-docket year.
 * The log started late in 2025 with a single entry, which isn't enough for a
 * slide; once a year has cleared this, every later year shows whatever it has.
 */
const OFF_DOCKET_FIRST_YEAR_MIN = 4;

/** The first year with enough log entries to show off the docket, or null. */
const firstOffDocketYear = (sources: RetrospectiveSources): number | null => {
    const perYear = new Map<number, number>();
    Object.values(sources.watched).forEach((entries) =>
        entries.forEach((entry) => {
            const y = logYear(entry);
            if (y !== null) perYear.set(y, (perYear.get(y) ?? 0) + 1);
        })
    );
    const years = [...perYear].filter(([, n]) => n >= OFF_DOCKET_FIRST_YEAR_MIN).map(([y]) => y);
    return years.length ? Math.min(...years) : null;
};

/** How many films more than one member logged the off-docket slide shows. */
export const SHARED_FILMS_SHOWN = 5;

/**
 * The club members a log review says the owner watched the film with: any in
 * `club.json` named after a "with" in the same sentence, as in "saw this at the
 * Heights with Jenny and Joey". The intern counts too. The retrospective treats
 * them as having logged it as well.
 */
const companionsOf = (logged: LoggedFilm, members: TeamMember[]): string[] => {
    const blurb = logged.entry.blurb;
    if (!blurb) return [];
    const clauses = blurb
        .split(/[.!?\n]+/)
        .flatMap((sentence) => sentence.match(/\bwith\b(.*)/i)?.[1] ?? []);
    return members
        .filter((m) => !sameName(m.name, logged.member))
        .filter((m) => clauses.some((clause) => new RegExp(`\\b${m.name}\\b`).test(clause)))
        .map((m) => m.name);
};

/**
 * Who logged what in the year: every entry under its owner, and each film once
 * more for anyone its review says they watched it with, unless that member
 * logged it themselves.
 */
const offDocketLogs = (
    logged: LoggedFilm[],
    members: TeamMember[]
): { member: string; logged: LoggedFilm }[] => {
    const key = (member: string, imdbID: string) => `${member.toLowerCase()}|${imdbID}`;
    const seen = new Set(logged.map((l) => key(l.member, l.imdbID)));
    return logged.flatMap((l) => [
        { member: l.member, logged: l },
        ...companionsOf(l, members).flatMap((member) => {
            if (seen.has(key(member, l.imdbID))) return [];
            seen.add(key(member, l.imdbID));
            return [{ member, logged: l }];
        }),
    ]);
};

// ---------------------------------------------------------------------------
// Taste: where club films and log films meet
// ---------------------------------------------------------------------------

/**
 * What the taste slide reads from a film, whichever source it came
 * from. Both a `Film` and a {@link LoggedFilm} are mapped into this, so neither
 * reaches a function written for the other.
 */
interface TasteInput {
    source: 'club' | 'log';
    imdbID: string;
    genres: string[];
    decade: string | null;
    /** Club films only. */
    country: string | null;
}

const tasteOfFilm = (film: Film): TasteInput => ({
    source: 'club',
    imdbID: film.imdbID,
    genres: listed(film.genre),
    decade: decadeOf(film.year),
    country: listed(film.country)[0] ?? null,
});

const tasteOfLogged = (logged: LoggedFilm): TasteInput => ({
    source: 'log',
    imdbID: logged.imdbID,
    genres: listed(logged.genre),
    decade: decadeOf(logged.year),
    country: null,
});

// ---------------------------------------------------------------------------
// People: who a member kept coming back to
// ---------------------------------------------------------------------------

/**
 * How many different films a member's log needs in the year before their
 * people are counted. With fewer, "twice" is mostly the club's films
 * crediting someone twice, which the club's own deck already says.
 */
export const PEOPLE_MIN_LOG = 4;

/**
 * How far down the billing an actor counts: where CI caps a log film's cast,
 * so a club film's longer cast doesn't count for more than a log film's.
 */
const CAST_DEPTH = 8;

/** People shown in each of directors, cast and crew. */
const PEOPLE_LIMIT = 3;

/** A log film's TMDb crew jobs, as the slide names them; others aren't counted. */
const CREW_JOBS: Record<string, PersonJob> = {
    Director: 'Director',
    Screenplay: 'Writer',
    Writer: 'Writer',
    Story: 'Writer',
    'Director of Photography': 'Cinematographer',
};

/** One person's job on one film, whichever source credited it. */
interface FilmCredit {
    name: string;
    job: PersonJob;
    profileUrl: string | null;
    character?: string;
}

/** An actor's credit, with the part when the cast names one. */
const actorCredit = (
    name: string,
    character: string | null | undefined,
    profileUrl: string | null
): FilmCredit => {
    const part = character?.trim();
    return part
        ? { name: name.trim(), job: 'Actor', profileUrl, character: part }
        : { name: name.trim(), job: 'Actor', profileUrl };
};

/** OMDb's names, without the "(screenplay)" it sometimes adds after one. */
const namesIn = (field: string | null | undefined): string[] =>
    listed(field)
        .map((name) => name.replace(/\s*\([^)]*\)/g, '').trim())
        .filter(Boolean);

/** The top of a cast, without anyone there only in archive footage or uncredited. */
const billed = <T extends { name?: string | null; character?: string | null }>(
    cast: T[] | undefined
): (T & { name: string })[] =>
    (cast ?? [])
        .slice(0, CAST_DEPTH)
        .filter(
            (c): c is T & { name: string } => !!c.name?.trim() && !NOT_CAST.test(c.character ?? '')
        );

/**
 * A club film's people. Only the jobs a log film's summary also credits, so a
 * club film's editor or composer doesn't count where a log film's can't.
 */
const creditsOfClubFilm = (film: Film): FilmCredit[] => {
    const profile = (name: string) =>
        film.personProfiles?.[name.trim().toLowerCase()]?.profileUrl ?? null;
    const named = (field: string | undefined, job: PersonJob): FilmCredit[] =>
        namesIn(field).map((name) => ({ name, job, profileUrl: profile(name) }));
    const cast: FilmCredit[] = film.cast?.length
        ? billed(film.cast).map((c) =>
              actorCredit(c.name, c.character, c.profileUrl ?? profile(c.name))
          )
        : named(film.actors, 'Actor');
    return [
        ...named(film.director, 'Director'),
        ...cast,
        ...named(film.writer, 'Writer'),
        ...named(film.cinematographer, 'Cinematographer'),
    ];
};

/**
 * A log film's people, from its whole summary: TMDb's crew and cast, and
 * OMDb's director and writer where TMDb credits none. A slim summary has only
 * the OMDb names.
 */
const creditsOfSummary = (summary: ListFilmSummary): FilmCredit[] => {
    const crew = (summary.crew ?? []).flatMap((c): FilmCredit[] => {
        const job = c.job ? CREW_JOBS[c.job] : undefined;
        const name = c.name?.trim();
        return job && name ? [{ name, job, profileUrl: c.profileUrl ?? null }] : [];
    });
    const credited = (job: PersonJob) => crew.some((c) => c.job === job);
    const fallback = (field: string | null | undefined, job: PersonJob): FilmCredit[] =>
        credited(job) ? [] : namesIn(field).map((name) => ({ name, job, profileUrl: null }));
    return [
        ...crew,
        ...fallback(summary.director, 'Director'),
        ...fallback(summary.writer, 'Writer'),
        ...billed(summary.cast).map((c) => actorCredit(c.name, c.character, c.profileUrl ?? null)),
    ];
};

/**
 * The people on two or more of these films, in three groups. Each film counts
 * once per person however many jobs they had on it, and each person appears
 * once, in the first group they make: a writer-director among the directors,
 * not again among the writers.
 */
const repeatPeople = (
    films: { film: WorldFilm; withClub: boolean; score: number | null; credits: FilmCredit[] }[],
    logAverage: number | null
): MemberRetrospective['people'] => {
    interface Tallied {
        name: string;
        /** By imdbID, in the films' order. */
        on: Map<string, RepeatFilm>;
        profileUrl: string | null;
    }
    const people = new Map<string, Tallied>();
    films.forEach(({ film, withClub, score, credits }) =>
        credits.forEach(({ name, job, profileUrl, character }) => {
            const key = name.toLowerCase();
            const person = people.get(key) ?? { name, on: new Map(), profileUrl: null };
            const on = person.on.get(film.imdbID) ?? { film, withClub, score, roles: [] };
            if (!on.roles.includes(job)) on.roles.push(job);
            if (character && !on.character) on.character = character;
            person.on.set(film.imdbID, on);
            person.profileUrl ??= profileUrl;
            people.set(key, person);
        })
    );

    const placed = new Set<string>();
    const group = (jobs: PersonJob[]): RepeatPerson[] => {
        const ranked = [...people.entries()]
            .filter(([key]) => !placed.has(key))
            .map(([key, person]) => ({
                key,
                person,
                films: [...person.on.values()]
                    .filter((f) => f.roles.some((role) => jobs.includes(role)))
                    .map((f) => ({ ...f, roles: jobs.filter((job) => f.roles.includes(job)) })),
            }))
            .filter(({ films }) => films.length >= 2)
            .sort(
                (a, b) =>
                    b.films.length - a.films.length || a.person.name.localeCompare(b.person.name)
            )
            .slice(0, PEOPLE_LIMIT);
        return ranked.map(({ key, person, films }) => {
            placed.add(key);
            const withClub = films.filter((f) => f.withClub).length;
            const scores = films.map((f) => f.score).filter(validScore);
            return {
                name: person.name,
                roles: jobs.filter((job) => films.some((f) => f.roles.includes(job))),
                withClub,
                onOwn: films.length - withClub,
                films,
                average: scores.length >= 2 ? mean(scores) : null,
                profileUrl: person.profileUrl,
            };
        });
    };
    const directors = group(['Director']);
    const cast = group(['Actor']);
    const crew = group(['Writer', 'Cinematographer']);
    return directors.length || cast.length || crew.length
        ? { directors, cast, crew, logAverage }
        : null;
};

/**
 * The films on a member's log in the year whose cast and crew the page has to
 * fetch for {@link RetrospectiveSources.credits}: the ones that aren't club
 * films, and none when the log is too short for people to be counted.
 */
export const logFilmsForPeople = (
    year: number,
    memberName: string,
    sources: Pick<RetrospectiveSources, 'films' | 'watched'>
): string[] => {
    const ids = [
        ...new Set(
            logOf(sources.watched, memberName)
                .filter((entry) => logYear(entry) === year)
                .map((entry) => entry.imdbID)
        ),
    ];
    if (ids.length < PEOPLE_MIN_LOG) return [];
    const clubIds = new Set(sources.films.map((film) => film.imdbID));
    return ids.filter((id) => !clubIds.has(id));
};

// ---------------------------------------------------------------------------
// Reviews and reactions
// ---------------------------------------------------------------------------

const reactionCount = (responses: ResponsesFile, threadId: string): number =>
    Object.values(responses.threads[threadId]?.reactions ?? {}).reduce(
        (sum, members) => sum + (members?.length ?? 0),
        0
    );

/** The earliest the site recorded a member's score or review on a club film, if it did. */
const firstAdded = (film: Film, user: string): string | null => {
    const rating = film.movieClubInfo?.clubRatings.find((r) => sameName(r.user, user));
    const stamps = [rating?.scoreAddedAt, rating?.blurbAddedAt].filter((s): s is string => !!s);
    return stamps.sort()[0] ?? null;
};

/** One club review, as the slides quote it. */
const clubReview = (
    film: Film,
    rating: ClubRating,
    blurb: string,
    sources: RetrospectiveSources
): RetrospectiveReview => {
    const member = displayName(rating.user, sources.members);
    const threadId = reviewThreadId(member, film.imdbID);
    return {
        source: 'club',
        member,
        imdbID: film.imdbID,
        title: film.title,
        poster: film.poster || null,
        blurb,
        words: wordCount(blurb),
        score: validScore(rating.score) ? rating.score : null,
        threadId,
        reactions: reactionCount(sources.responses, threadId),
    };
};

/**
 * Club reviews written in the year: one added on the site counts when it was
 * added, and one from the sheet counts in the year of its screening.
 */
const clubReviewsIn = (year: number, sources: RetrospectiveSources): RetrospectiveReview[] =>
    sources.films.flatMap((film) =>
        (film.movieClubInfo?.clubRatings ?? []).flatMap((rating) => {
            const blurb = rating.blurb?.trim();
            if (!blurb) return [];
            const written = rating.blurbAddedAt ? instantYear(rating.blurbAddedAt) : clubYear(film);
            if (written !== year) return [];
            return [clubReview(film, rating, blurb, sources)];
        })
    );

/**
 * Voices from the future: reviews of the year's club films written in a later
 * year by someone who only joined the club after it ({@link CLUB_YEARS}). They
 * still count in the year they were written; this only lets a year borrow them.
 */
const futureVoices = (year: number, sources: RetrospectiveSources): FutureReview[] =>
    clubFilmsIn(sources.films, year).flatMap((film) =>
        (film.movieClubInfo?.clubRatings ?? []).flatMap((rating) => {
            const blurb = rating.blurb?.trim();
            const writtenAt = rating.blurbAddedAt;
            if (!blurb || !writtenAt || (instantYear(writtenAt) ?? -Infinity) <= year) return [];
            const joined = CLUB_YEARS[rating.user.trim().toLowerCase()]?.joined;
            if (joined === undefined || joined <= year) return [];
            return [{ ...clubReview(film, rating, blurb, sources), writtenAt }];
        })
    );

const logReviews = (logged: LoggedFilm[], responses: ResponsesFile): RetrospectiveReview[] =>
    logged.flatMap((l) => {
        const blurb = l.entry.blurb?.trim();
        if (!blurb) return [];
        const threadId = logThreadId(l.member, l.imdbID);
        return [
            {
                source: 'log' as const,
                member: l.member,
                imdbID: l.imdbID,
                title: l.title ?? l.imdbID,
                poster: l.poster,
                blurb,
                words: wordCount(blurb),
                score: validScore(l.entry.score) ? l.entry.score : null,
                threadId,
                reactions: reactionCount(responses, threadId),
            },
        ];
    });

const longestReview = (reviews: RetrospectiveReview[]): RetrospectiveReview =>
    reviews.reduce((best, r) => (r.words > best.words ? r : best));

const mostReactedReview = (reviews: RetrospectiveReview[]): RetrospectiveReview | null => {
    const top = reviews.reduce<RetrospectiveReview | null>(
        (best, r) => (r.reactions > (best?.reactions ?? 0) ? r : best),
        null
    );
    return top && top.reactions > 0 ? top : null;
};

/**
 * Every thread the site could have hung reactions on, with the year its subject
 * belongs to. Reactions carry no date of their own, so this is how one is dated.
 */
const threadIndex = (
    sources: RetrospectiveSources,
    clubIndex: Map<string, Film>
): Map<string, { year: number; subject: ThreadSubject }> => {
    const index = new Map<string, { year: number; subject: ThreadSubject }>();
    const add = (year: number | null, subject: ThreadSubject) => {
        if (year !== null) index.set(subject.threadId, { year, subject });
    };

    sources.films.forEach((film) => {
        const year = clubYear(film);
        add(year, {
            threadId: clubThreadId(film.imdbID),
            kind: 'club',
            title: film.title,
            member: null,
            imdbID: film.imdbID,
            listId: null,
        });
        film.movieClubInfo?.clubRatings.forEach((rating) => {
            const member = displayName(rating.user, sources.members);
            add(instantYear(firstAdded(film, rating.user)) ?? year, {
                threadId: reviewThreadId(member, film.imdbID),
                kind: 'review',
                title: film.title,
                member,
                imdbID: film.imdbID,
                listId: null,
            });
        });
    });

    Object.entries(sources.watched).forEach(([owner, entries]) => {
        const member = displayName(owner, sources.members);
        entries.forEach((entry) => {
            const logged = resolveLogged(member, entry, sources, clubIndex);
            add(logYear(entry), {
                threadId: logThreadId(member, entry.imdbID),
                kind: 'log',
                title: logged.title ?? entry.imdbID,
                member,
                imdbID: entry.imdbID,
                listId: null,
            });
        });
    });

    sources.lists.forEach((list) =>
        add(instantYear(list.createdAt), {
            threadId: listThreadId(list.id),
            kind: 'list',
            title: list.name,
            member: list.owner,
            imdbID: null,
            listId: list.id,
        })
    );

    return index;
};

// ---------------------------------------------------------------------------
// Trophies
// ---------------------------------------------------------------------------

/**
 * Every award given in the year: a sheet award with its screening, a site award
 * when it was handed out — which may be a year after the film it was for.
 */
const trophiesIn = (year: number, sources: RetrospectiveSources): MemberTrophy[] => {
    const awardedAt = new Map<string, string>();
    Object.entries(sources.trophies).forEach(([imdbID, trophies]) =>
        trophies.forEach((t) => awardedAt.set(`${imdbID}\n${t.id}`, t.awardedAt))
    );
    const clubIndex = new Map(sources.films.map((f) => [f.imdbID, f]));

    return getClubTrophies(sources.films, sources.trophies).filter((trophy) =>
        trophy.source === 'sheet'
            ? clubYear(clubIndex.get(trophy.film.imdbID)!) === year
            : instantYear(awardedAt.get(`${trophy.film.imdbID}\n${trophy.id}`)) === year
    );
};

// ---------------------------------------------------------------------------
// Club figures
// ---------------------------------------------------------------------------

/** Every field a club film credits people in, as `getAllFilmCreditsForPerson` reads them. */
const CREDIT_FIELDS = [
    'director',
    'writer',
    'actors',
    'cinematographer',
    'editor',
    'productionDesigner',
    'musicComposer',
    'costumeDesigner',
] as const;

/** Everyone a film credits, by name, once each. */
const creditedNames = (films: Film[]): string[] => {
    const names = new Map<string, string>();
    films.forEach((film) =>
        [
            ...CREDIT_FIELDS.flatMap((field) => listed(film[field])),
            ...(film.cast ?? []).map((c) => c.name),
        ]
            .map((name) => name?.trim())
            .filter((name): name is string => !!name)
            .forEach((name) => {
                const key = name.toLowerCase();
                if (!names.has(key)) names.set(key, name);
            })
    );
    return [...names.values()];
};

/** How much a set of credits says about a person: directing most, then acting and writing. */
const ROLE_WEIGHT: Record<string, number> = { Director: 3, Actor: 2, Writer: 2 };
const weightOf = (credits: Credit[]): number =>
    credits.reduce(
        (sum, c) => sum + Math.max(1, ...c.roles.map((role) => ROLE_WEIGHT[role] ?? 1)),
        0
    );

/** The part a person played in a film, as its TMDb cast lists it. */
const characterOf = (name: string, film: Film): string | undefined => {
    const key = name.trim().toLowerCase();
    const character = film.cast
        ?.find((c) => c.name?.trim().toLowerCase() === key)
        ?.character?.trim();
    return character || undefined;
};

const creditsOf = (name: string, films: Film[]): Credit[] =>
    getAllFilmCreditsForPerson(name, films).map(({ film, roles }) => {
        const character = roles.includes('Actor') ? characterOf(name, film) : undefined;
        return character ? { film, roles, character } : { film, roles };
    });

const FACES_LIMIT = 3;

/**
 * The people credited on the most of the year's films, through the same lookup
 * `useFrequentPersons` counts with — so the almanac and the retrospective name
 * the same people.
 */
const frequentFaces = (films: Film[]): ClubRetrospective['faces'] => {
    const faces = creditedNames(films)
        .map((name) => ({ name, credits: creditsOf(name, films) }))
        .filter((face) => face.credits.length >= 2)
        .sort(
            (a, b) =>
                b.credits.length - a.credits.length ||
                weightOf(b.credits) - weightOf(a.credits) ||
                a.name.localeCompare(b.name)
        )
        .slice(0, FACES_LIMIT);
    return faces.length ? faces : null;
};

/** "Self", "Herself - J's Daughter", "Self / Elizabeth Holmes": any part of it is them. */
const SELF_PART = /^(self|himself|herself|themselves|themself)\b/i;

/** Only in old footage, or not credited: not cast as themselves on the film. */
const NOT_CAST = /\b(archive|uncredited)/i;

const playsSelf = (character: string | null | undefined): boolean =>
    !!character &&
    !NOT_CAST.test(character) &&
    character.split('/').some((part) => SELF_PART.test(part.trim()));

/**
 * The people playing themselves on each of `films`, in cast order, with
 * `extra` (names by imdbID) for those the cast credits under a part's name.
 */
export const playingThemselves = (
    films: Film[],
    extra: Record<string, string[]> = PLAYING_THEMSELVES
): ClubRetrospective['themselves'] => {
    const themselves = films
        .map((film) => {
            const names = new Map<string, string>();
            const add = (name: string) => {
                const key = name.trim().toLowerCase();
                if (key && !names.has(key)) names.set(key, name.trim());
            };
            (film.cast ?? []).forEach((c) => c.name && playsSelf(c.character) && add(c.name));
            (extra[film.imdbID] ?? []).forEach(add);
            return { film, names: [...names.values()] };
        })
        .filter((f) => f.names.length > 0);
    return themselves.length ? themselves : null;
};

/** People on the year's films the club had already met on an earlier year's. */
const returningFaces = (
    year: number,
    films: Film[],
    allFilms: Film[],
    skip: Set<string>
): ClubRetrospective['returning'] => {
    const earlier = allFilms
        .map((film) => ({ film, year: clubYear(film) }))
        .filter((f): f is { film: Film; year: number } => f.year !== null && f.year < year);
    const yearOf = new Map(earlier.map((f) => [f.film.imdbID, f.year]));
    const earlierFilms = earlier.map((f) => f.film);

    const returning = creditedNames(films)
        .filter((name) => !skip.has(name.toLowerCase()))
        .map((name) => ({
            name,
            now: creditsOf(name, films),
            before: creditsOf(name, earlierFilms)
                .map((c) => ({ ...c, year: yearOf.get(c.film.imdbID)! }))
                .sort((a, b) => b.year - a.year),
        }))
        .filter((person) => person.before.length > 0)
        .sort(
            (a, b) =>
                b.now.length + b.before.length - (a.now.length + a.before.length) ||
                weightOf([...b.now, ...b.before]) - weightOf([...a.now, ...a.before]) ||
                a.name.localeCompare(b.name)
        )
        .slice(0, FACES_LIMIT);
    return returning.length ? returning : null;
};

/** Fewer words than this is a one-liner, quoted only to hear from its writer at all. */
const FULL_REVIEW_WORDS = 8;

/**
 * A few reviews worth quoting, as evenly spread across the writers as the
 * number allows: everyone once, their fullest, before anyone twice. A second
 * quote from anyone skips their one-liners while someone has a fuller review
 * left. No film is quoted twice unless it's the only way to hear from someone.
 * Voices from the future go last.
 */
const highlightReviews = (reviews: RetrospectiveReview[], limit: number): RetrospectiveReview[] => {
    const ranked = [...reviews].sort((a, b) => b.words - a.words || b.reactions - a.reactions);
    const queues = new Map<string, RetrospectiveReview[]>();
    ranked.forEach((r) => queues.set(r.member, [...(queues.get(r.member) ?? []), r]));

    const picked: RetrospectiveReview[] = [];
    const films = new Set<string>();
    const heard = new Set<string>();
    // Rounds of one each, until a round finds nothing to take.
    const rounds = (takes: (r: RetrospectiveReview) => boolean) => {
        let took = true;
        while (took && picked.length < limit) {
            took = false;
            for (const [member, queue] of queues) {
                if (picked.length >= limit) break;
                const fresh = queue.findIndex((r) => !films.has(r.imdbID) && takes(r));
                const at = fresh >= 0 || heard.has(member) || !queue.length ? fresh : 0;
                if (at < 0) continue;
                const [next] = queue.splice(at, 1);
                picked.push(next);
                films.add(next.imdbID);
                heard.add(member);
                took = true;
            }
        }
    };
    rounds((r) => !heard.has(r.member) || r.words >= FULL_REVIEW_WORDS);
    rounds(() => true);
    return [...picked.filter((r) => !r.writtenAt), ...picked.filter((r) => r.writtenAt)];
};

/**
 * A member's reviews to quote: their three highest-scored, then the lowest
 * score they reviewed last. Ties go to the fuller review, and no film appears
 * twice. When too few reviews carry a score, the fullest unscored ones fill in.
 */
const memberHighlightReviews = (reviews: RetrospectiveReview[]): RetrospectiveReview[] => {
    const scored = reviews.filter((r) => r.score !== null);
    const byScore = (dir: 1 | -1) =>
        [...scored].sort((a, b) => dir * (b.score! - a.score!) || b.words - a.words);
    const top: RetrospectiveReview[] = [];
    const films = new Set<string>();
    for (const r of byScore(1)) {
        if (top.length >= 3) break;
        if (films.has(r.imdbID)) continue;
        top.push(r);
        films.add(r.imdbID);
    }
    const lowest = byScore(-1).find((r) => !films.has(r.imdbID));
    const picked = lowest ? [...top, lowest] : top;
    if (picked.length >= 4) return picked;
    const used = new Set(picked.map((r) => r.imdbID));
    const fill = highlightReviews(
        reviews.filter((r) => !used.has(r.imdbID)),
        4 - picked.length
    );
    // Keep the lowest-scored review last.
    return lowest ? [...top, ...fill, lowest] : [...top, ...fill];
};

/**
 * The quotes with someone allowed to open them ({@link WORDS_NEVER_FIRST})
 * moved to the front, the rest in order. A voice from the present is
 * preferred; one from the future opens only when nobody else can.
 */
const openWithAllowed = (reviews: RetrospectiveReview[]): RetrospectiveReview[] => {
    const allowed = (r: RetrospectiveReview) =>
        !WORDS_NEVER_FIRST.includes(r.member.trim().toLowerCase());
    const at = [
        reviews.findIndex((r) => allowed(r) && !r.writtenAt),
        reviews.findIndex(allowed),
    ].find((i) => i >= 0);
    return at === undefined || at === 0
        ? reviews
        : [reviews[at], ...reviews.slice(0, at), ...reviews.slice(at + 1)];
};

/** Text with its runs of whitespace made single spaces, for comparing quotes. */
const flatText = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * A featured review, carrying its hand-picked line while the review still
 * says it word for word; null when the review isn't one of the year's.
 */
const featured = (
    pick: FeaturedReview,
    reviews: RetrospectiveReview[]
): RetrospectiveReview | null => {
    const id = typeof pick === 'string' ? pick : pick.id;
    const review = reviews.find((r) => r.threadId === id);
    if (!review || typeof pick === 'string') return review ?? null;
    const line = flatText(pick.excerpt);
    return line && flatText(review.blurb).includes(line) ? { ...review, excerpt: line } : review;
};

/** The club's hand-picked quotes first, then the fullest reviews to make up the number. */
const featuredReviews = (reviews: RetrospectiveReview[], limit: number): RetrospectiveReview[] => {
    const picked = FEATURED_CLUB_REVIEWS.map((pick) => featured(pick, reviews)).filter(
        (r): r is RetrospectiveReview => !!r
    );
    if (picked.length >= limit) return picked.slice(0, limit);
    const used = new Set(picked.map((r) => r.imdbID));
    const rest = highlightReviews(
        reviews.filter((r) => !used.has(r.imdbID)),
        limit - picked.length
    );
    return [...picked, ...rest];
};

// ---------------------------------------------------------------------------
// Standout: how the year differed from every other
// ---------------------------------------------------------------------------

/** One measure of a year's films, with the films that make it, highest first. */
interface Figure {
    value: number;
    share?: { count: number; of: number };
    films: Film[];
}

interface Measure {
    /** The year's figure, from its club films and the members with the club that year. */
    figure: (films: FilmWithDate[], members: TeamMember[]) => Figure | null;
    /** The figure as the slide prints it, so a record is one the reader can see. */
    shown: (value: number) => number;
    /** An average or a share, which says little about a year of only a film or two. */
    rate: boolean;
}

const toTenth = (n: number): number => Math.round(n * 10) / 10;

/** The members' scores on a film, guests' left out. */
const memberScoresOn = (film: Film, members: TeamMember[]): number[] =>
    (film.movieClubInfo?.clubRatings ?? [])
        .filter((r) => validScore(r.score) && members.some((m) => sameName(m.name, r.user)))
        .map((r) => r.score as number);

/** The mean of a figure taken film by film, with the films highest first. */
const averaged = (films: Film[], of: (film: Film) => number | null): Figure | null => {
    const ranked = films
        .map((film) => ({ film, value: of(film) }))
        .filter((f): f is { film: Film; value: number } => f.value !== null)
        .sort((a, b) => b.value - a.value);
    const value = mean(ranked.map((f) => f.value));
    return value === null ? null : { value, films: ranked.map((f) => f.film) };
};

/** The percentage of the films whose first value in a category passes `test`. */
const shareOf = (
    films: Film[],
    category: 'country' | 'language',
    test: (value: string) => boolean
): Figure | null => {
    const known = films.filter((film) => categoryValuesOf(film, category).length);
    const matching = known.filter((film) => test(categoryValuesOf(film, category)[0]));
    return known.length
        ? {
              value: (matching.length / known.length) * 100,
              share: { count: matching.length, of: known.length },
              films: matching,
          }
        : null;
};

/** A count of the year's films, or of something about them, with the films in watch order. */
const counted =
    (count: (films: FilmWithDate[]) => number) =>
    (films: FilmWithDate[]): Figure | null =>
        films.length ? { value: count(films), films } : null;

const MEASURES = {
    /**
     * The members' average score: the mean of each film's average, from those
     * with the club that year. Popcorn pods aren't in it. The count slide's
     * year-by-year averages are this.
     */
    score: {
        rate: true,
        shown: toTenth,
        figure: (films, members) =>
            averaged(
                films.filter((film) => !film.popcornPod),
                (film) => mean(memberScoresOn(film, members))
            ),
    },
    films: { rate: false, shown: Math.round, figure: counted((films) => films.length) },
    hours: {
        rate: false,
        shown: Math.round,
        figure: counted(
            (films) => minutesOf(films.filter((f) => !isPodFilm(f)).map((f) => f.runtime)) / 60
        ),
    },
    countries: {
        rate: false,
        shown: Math.round,
        figure: counted((films) => categoryCounts(films, 'country').length),
    },
    languages: {
        rate: false,
        shown: Math.round,
        figure: counted((films) => categoryCounts(films, 'language').length),
    },
    notEnglish: {
        rate: true,
        shown: Math.round,
        figure: (films) => shareOf(films, 'language', (language) => language !== 'English'),
    },
    notAmerican: {
        rate: true,
        shown: Math.round,
        figure: (films) => shareOf(films, 'country', (country) => country !== 'United States'),
    },
    releaseYear: {
        rate: true,
        shown: Math.round,
        figure: (films) =>
            averaged(films, (film) => (decadeOf(film.year) ? parseInt(film.year, 10) : null)),
    },
    /** How far apart the members' scores on a film were, highest to lowest, on average. */
    spread: {
        rate: true,
        shown: toTenth,
        figure: (films, members) =>
            averaged(
                films.filter((film) => !film.popcornPod),
                (film) => {
                    const scores = memberScoresOn(film, members);
                    return scores.length >= 2 ? Math.max(...scores) - Math.min(...scores) : null;
                }
            ),
    },
    runtime: {
        rate: true,
        shown: Math.round,
        figure: (films) => averaged(films, (film) => parseRuntime(film.runtime)),
    },
    months: {
        rate: false,
        shown: Math.round,
        figure: counted((films) => new Set(films.map((f) => f.parsedWatchDate.getUTCMonth())).size),
    },
} satisfies Record<string, Measure>;

type MeasureName = keyof typeof MEASURES;

/**
 * Each standout: the measure, and whether the year has to have the most of it
 * or the least. The order is the order they're tried in.
 *
 * A lowest score is tried last. Our averages have drifted down most years, so
 * tried second it would be most years' standout, and a year should be
 * remembered for where it took us before how it scored.
 */
const STANDOUTS: { kind: StandoutKind; measure: MeasureName; most: boolean }[] = [
    { kind: 'highest-score', measure: 'score', most: true },
    { kind: 'most-films', measure: 'films', most: true },
    { kind: 'most-hours', measure: 'hours', most: true },
    { kind: 'most-countries', measure: 'countries', most: true },
    { kind: 'most-languages', measure: 'languages', most: true },
    { kind: 'least-english', measure: 'notEnglish', most: true },
    { kind: 'least-american', measure: 'notAmerican', most: true },
    { kind: 'oldest', measure: 'releaseYear', most: false },
    { kind: 'agreed', measure: 'spread', most: false },
    { kind: 'divided', measure: 'spread', most: true },
    { kind: 'newest', measure: 'releaseYear', most: true },
    { kind: 'longest', measure: 'runtime', most: true },
    { kind: 'most-months', measure: 'months', most: true },
    { kind: 'lowest-score', measure: 'score', most: false },
];

/** Fewer years than this, and topping them is hardly standing out. */
const STANDOUT_MIN_YEARS = 3;
/** A year with fewer films than this has no average or share worth comparing. */
const STANDOUT_MIN_FILMS = 3;
/**
 * A year with fewer of a member's picks than this has no average or share of
 * them worth comparing. Lower than {@link STANDOUT_MIN_FILMS}: two or three a
 * year is a full year of picks.
 */
const STANDOUT_MIN_PICKS = 2;

/** The members with the club in a year. */
const membersIn = (year: number, sources: RetrospectiveSources): TeamMember[] =>
    sources.members.filter((member) => inClubIn(member, year));

/** A measure's figure for one year, or null when the year hasn't one. */
const figureIn = (
    name: MeasureName,
    year: number,
    sources: RetrospectiveSources
): Figure | null => {
    const measure: Measure = MEASURES[name];
    const films = clubFilmsIn(sources.films, year);
    if (measure.rate && films.length < STANDOUT_MIN_FILMS) return null;
    return measure.figure(films, membersIn(year, sources));
};

/** Every year with a club screening, earliest first. */
const clubYears = (films: Film[]): number[] =>
    [...new Set(films.map(clubYear).filter((y): y is number => y !== null))].sort((a, b) => a - b);

/**
 * The first of `standouts` the year holds outright against every other of
 * `years` with a figure, later ones included, compared as the slide prints
 * them, so a tie on the page is no record.
 */
const recordIn = <K extends string, M extends string>(
    year: number,
    years: number[],
    standouts: { kind: K; measure: M; most: boolean; subject?: string }[],
    figureOf: (measure: M, year: number) => Figure | null,
    shownOf: (measure: M, value: number) => number,
    /** A film behind a year's figure, with the scores the slide shows beside it. */
    describe: (film: Film, year: number) => StandoutFilm,
    /**
     * How many years, this one among them, it takes to stand out, and whether
     * matching the best of the others will do: a member's last resorts, so
     * that every year they were there has something of its own.
     */
    { minYears = STANDOUT_MIN_YEARS, ties = false }: { minYears?: number; ties?: boolean } = {}
): Standout<K> | null => {
    const byMeasure = new Map<M, ({ year: number; shown: number } & Figure)[]>();
    const figuresOf = (name: M) => {
        if (!byMeasure.has(name)) {
            byMeasure.set(
                name,
                years.flatMap((y) => {
                    const figure = figureOf(name, y);
                    return figure
                        ? [{ year: y, shown: shownOf(name, figure.value), ...figure }]
                        : [];
                })
            );
        }
        return byMeasure.get(name)!;
    };

    for (const { kind, measure, most, subject } of standouts) {
        const figures = figuresOf(measure);
        const mine = figures.find((f) => f.year === year);
        const others = figures.filter((f) => f.year !== year);
        if (!mine || figures.length < minYears) continue;
        const beats = (o: { shown: number }) =>
            most
                ? mine.shown > o.shown || (ties && mine.shown === o.shown)
                : mine.shown < o.shown || (ties && mine.shown === o.shown);
        if (!others.every(beats)) continue;
        const next = (most ? Math.max : Math.min)(...others.map((o) => o.shown));
        // Most telling first: the highest for a most, the lowest for a least.
        const telling = (films: Film[]) => (most ? films : [...films].reverse());
        return {
            kind,
            years: figures.map((f) => ({
                year: f.year,
                value: f.shown,
                films: telling(f.films).map((film) => describe(film, f.year)),
            })),
            next: others.length
                ? { value: next, years: others.filter((o) => o.shown === next).map((o) => o.year) }
                : null,
            share: mine.share ?? null,
            films: telling(mine.films),
            ...(subject === undefined ? {} : { subject }),
        };
    }
    return null;
};

/**
 * Fewer scored picks than this, all years together, and the best of them is
 * hardly the best of anything.
 */
const BEST_PICK_MIN_PICKS = 3;

/**
 * Their picks in `year` with the highest members' average, at a tenth, of every
 * pick they've made with the club. Each film's average is the members with the
 * club the year it was watched, theirs among them, as
 * {@link MEMBER_MEASURES.picksLoved} takes it, so guests don't move it.
 */
const bestPickIn = (
    year: number,
    member: TeamMember,
    sources: RetrospectiveSources
): MemberRetrospective['bestPick'] => {
    const scored = sources.films.flatMap((film) => {
        const watched = clubYear(film);
        if (watched === null || isPodFilm(film)) return [];
        if (!sameName(film.movieClubInfo?.selector, member.name)) return [];
        const average = mean(memberScoresOn(film, membersIn(watched, sources)));
        return average === null ? [] : [{ film, year: watched, average }];
    });
    if (scored.length < BEST_PICK_MIN_PICKS) return null;
    if (new Set(scored.map((s) => s.year)).size < 2) return null;
    const top = Math.max(...scored.map((s) => toTenth(s.average)));
    const best = scored.filter((s) => toTenth(s.average) === top);
    const theirs = best.filter((s) => s.year === year);
    if (!theirs.length) return null;
    return { films: theirs.map((s) => s.film), average: top, tied: best.length > 1 };
};

/** How far down their scores a favourite can sit and still be worth placing. */
const HIGHEST_PLACE_MAX = 10;

/**
 * Where a score of `best` sits among every club score they've given, any
 * year, popcorn pods aside: null unless it's in their top {@link HIGHEST_PLACE_MAX} and top
 * quarter, and some of those scores are from another year than `year`.
 */
const placeAmong = (
    best: number,
    year: number,
    name: string,
    films: Film[]
): NonNullable<MemberRetrospective['scores']>['highestPlace'] => {
    const ever = films.flatMap((film) => {
        if (isPodFilm(film)) return [];
        const watched = clubYear(film);
        const rating = film.movieClubInfo?.clubRatings.find((r) => sameName(r.user, name));
        return watched !== null && validScore(rating?.score)
            ? [{ year: watched, score: rating!.score }]
            : [];
    });
    if (!ever.some((s) => s.year !== year)) return null;
    const place = 1 + ever.filter((s) => s.score > best).length;
    if (place > HIGHEST_PLACE_MAX || place > ever.length / 4) return null;
    return { place, tied: ever.filter((s) => s.score === best).length - 1, of: ever.length };
};

/** IMDb scores out of ten; the club, out of nine. */
const IMDB_TO_CLUB = 9 / 10;
/** Fewer films than this with an IMDb rating, and their usual gap means little. */
const WORLD_MIN_FILMS = 4;
/** How far, on the club's scale, a score has to sit from IMDb's to be told. */
const WORLD_MIN_GAP = 0.5;

type WorldCandidate = { film: WorldFilm; score: number; imdb: number; source: 'club' | 'log' };

/**
 * The film they were most out of step with IMDb on ({@link
 * MemberRetrospective.world}), from every film they scored that IMDb rated.
 * `skip` is their favourite and the breakaway's film, left for their own
 * slides but still counted in their usual gap.
 */
const outOfStep = (
    candidates: WorldCandidate[],
    skip: (string | undefined)[]
): MemberRetrospective['world'] => {
    if (candidates.length < WORLD_MIN_FILMS) return null;
    const gapOf = (c: WorldCandidate) => c.score - c.imdb * IMDB_TO_CLUB;
    const usual = mean(candidates.map(gapOf))!;
    const shown = candidates.filter((c) => !skip.includes(c.film.imdbID));
    // The first of the widest, so a tie goes to the club film, then the earlier log.
    const widest = (pool: WorldCandidate[], sign: 1 | -1) =>
        pool.reduce<WorldCandidate | null>(
            (best, c) => (!best || sign * gapOf(c) > sign * gapOf(best) ? c : best),
            null
        );
    const warm = widest(
        shown.filter((c) => gapOf(c) >= WORLD_MIN_GAP && gapOf(c) > usual),
        1
    );
    const cold = widest(
        shown.filter((c) => gapOf(c) <= -WORLD_MIN_GAP && gapOf(c) < usual),
        -1
    );
    const pick =
        warm && cold ? (gapOf(warm) - usual >= usual - gapOf(cold) ? warm : cold) : (warm ?? cold);
    return pick && { ...pick, warmer: pick === warm };
};

/** The first standout the year holds outright against every other year with club films. */
const standoutIn = (year: number, sources: RetrospectiveSources): Standout | null =>
    recordIn(
        year,
        clubYears(sources.films),
        STANDOUTS,
        (name, y) => figureIn(name, y, sources),
        (name, value) => MEASURES[name].shown(value),
        (film, y) => ({
            film,
            score: null,
            room: mean(memberScoresOn(film, membersIn(y, sources))),
        })
    );

// Member standout: how their year differed from their own others

interface MemberMeasure {
    /**
     * Which of the year's club films it's taken over: every one they scored,
     * for a measure of their scores, or only their own picks, for a measure of
     * the films, which would otherwise be the club's figure over again.
     */
    over: 'scored' | 'picks';
    /** Their figure for a year, from those films. */
    figure: (films: FilmWithDate[], name: string, members: TeamMember[]) => Figure | null;
    shown: (value: number) => number;
    rate: boolean;
}

/** One of the club's measures of the films, taken over a member's own picks. */
const ofTheirPicks = (measure: Measure): MemberMeasure => ({
    ...measure,
    over: 'picks',
    figure: (films, _name, members) => measure.figure(films, members),
});

/** A member's own score on a film, or null when they gave none. */
const theirScoreOn = (film: Film, name: string): number | null => {
    const rating = film.movieClubInfo?.clubRatings.find((r) => sameName(r.user, name));
    return validScore(rating?.score) ? rating!.score : null;
};

const MEMBER_MEASURES = {
    /**
     * Their average score over the club films they scored, popcorn pods
     * included: the figure their scores slide prints.
     */
    score: {
        over: 'scored',
        rate: true,
        shown: toTenth,
        figure: (films, name) => averaged(films, (film) => theirScoreOn(film, name)),
    },
    countries: ofTheirPicks(MEASURES.countries),
    languages: ofTheirPicks(MEASURES.languages),
    notEnglish: ofTheirPicks(MEASURES.notEnglish),
    notAmerican: ofTheirPicks(MEASURES.notAmerican),
    releaseYear: ofTheirPicks(MEASURES.releaseYear),
    runtime: ofTheirPicks(MEASURES.runtime),
    /**
     * How the club received their picks: the members' average score on each,
     * theirs among them, averaged. The same per-film average the club deck
     * uses, so guests don't move it. Only ever a high: a year their picks went
     * down less well is no record to tell them about.
     */
    picksLoved: {
        over: 'picks',
        rate: true,
        shown: toTenth,
        figure: (films, _name, members) =>
            averaged(films, (film) => mean(memberScoresOn(film, members))),
    },
    /**
     * How far their score sat from the rest of the room's average on a film,
     * either way, on average. The room is the other members with the club that
     * year; a guest's score doesn't move it. Popcorn pods aren't in it.
     */
    apart: {
        over: 'scored',
        rate: true,
        shown: toTenth,
        figure: (films, name, members) =>
            averaged(
                films.filter((film) => !film.popcornPod),
                (film) => {
                    const theirs = theirScoreOn(film, name);
                    const room = mean(
                        memberScoresOn(
                            film,
                            members.filter((m) => !sameName(m.name, name))
                        )
                    );
                    return theirs === null || room === null ? null : Math.abs(theirs - room);
                }
            ),
    },
} satisfies Record<string, MemberMeasure>;

/**
 * Their best score on one kind of film in a year: from one country, of one
 * decade, genre or language, as the almanac counts a film under them. A record
 * one film can hold, so a member with few picks, or a kind of film the club
 * rarely meets, still has something of their own to say.
 */
const bestOf = (category: FavouriteCategory, value: string): MemberMeasure => ({
    over: 'scored',
    rate: false,
    shown: toTenth,
    figure: (films, name) => {
        const ranked = films
            .filter((film) => categoryValuesOf(film, category).includes(value))
            .map((film) => ({ film, score: theirScoreOn(film, name) }))
            .filter((f): f is { film: FilmWithDate; score: number } => f.score !== null)
            .sort((a, b) => b.score - a.score);
        return ranked.length ? { value: ranked[0].score, films: ranked.map((f) => f.film) } : null;
    },
});

/**
 * The order their favourites are tried in: where a film is from first, then
 * when, then what kind, and its language last, which mostly repeats its country.
 */
const FAVOURITE_CATEGORIES: FavouriteCategory[] = ['country', 'decade', 'genre', 'language'];

/** A fixed measure, or their best score on one kind of film: `"genre:Horror"`. */
type MemberMeasureName = keyof typeof MEMBER_MEASURES | `${FavouriteCategory}:${string}`;

const memberMeasure = (name: MemberMeasureName): MemberMeasure => {
    const split = name.indexOf(':');
    return split === -1
        ? MEMBER_MEASURES[name as keyof typeof MEMBER_MEASURES]
        : bestOf(name.slice(0, split) as FavouriteCategory, name.slice(split + 1));
};

const MEMBER_STANDOUTS: { kind: MemberStandoutKind; measure: MemberMeasureName; most: boolean }[] =
    [
        { kind: 'highest-score', measure: 'score', most: true },
        { kind: 'lowest-score', measure: 'score', most: false },
        { kind: 'picks-loved', measure: 'picksLoved', most: true },
        { kind: 'most-countries', measure: 'countries', most: true },
        { kind: 'most-languages', measure: 'languages', most: true },
        { kind: 'least-english', measure: 'notEnglish', most: true },
        { kind: 'least-american', measure: 'notAmerican', most: true },
        { kind: 'oldest', measure: 'releaseYear', most: false },
        { kind: 'agreed', measure: 'apart', most: false },
        { kind: 'divided', measure: 'apart', most: true },
        { kind: 'newest', measure: 'releaseYear', most: true },
        { kind: 'longest', measure: 'runtime', most: true },
    ];

/**
 * The first member standout their year holds outright against every other
 * year they were with the club and had a figure for: a year they picked
 * nothing has none of the measures of their picks. Failing all of those, their
 * best score on one kind of film they saw this year, against their best on it
 * in other years ({@link bestOf}).
 */
const memberStandoutIn = (
    year: number,
    member: TeamMember,
    sources: RetrospectiveSources
): Standout<MemberStandoutKind> | null => {
    const theirFilmsIn = (y: number, over: MemberMeasure['over']) =>
        clubFilmsIn(sources.films, y).filter((film) =>
            over === 'scored'
                ? theirScoreOn(film, member.name) !== null
                : !isPodFilm(film) && sameName(film.movieClubInfo?.selector, member.name)
        );
    const years = clubYears(sources.films).filter((y) => inClubIn(member, y));
    const minFilms = (measure: MemberMeasure) =>
        measure.over === 'picks' ? STANDOUT_MIN_PICKS : STANDOUT_MIN_FILMS;
    // Their favourites, category by category: within each, the kinds of film
    // they've met in the most years first, where a record means the most.
    const scored = years.map((y) => theirFilmsIn(y, 'scored'));
    const categoryOf = (kind: FavouriteKind) => kind.replace('-favourite', '') as FavouriteCategory;
    const valuesOf = (films: Film[], kind: FavouriteKind) =>
        new Set(films.flatMap((film) => categoryValuesOf(film, categoryOf(kind))));
    const favourites = FAVOURITE_CATEGORIES.flatMap((category) => {
        const valuesIn = (films: Film[]) => valuesOf(films, `${category}-favourite`);
        const theirs = scored.map(valuesIn);
        const yearsWith = (value: string) => theirs.filter((v) => v.has(value)).length;
        return [...valuesIn(theirFilmsIn(year, 'scored'))]
            .sort((a, b) => yearsWith(b) - yearsWith(a) || a.localeCompare(b))
            .map((value) => ({
                kind: `${category}-favourite` as const,
                measure: `${category}:${value}` as const,
                most: true,
                subject: value,
            }));
    });
    const recordOf = (
        standouts: typeof favourites | typeof MEMBER_STANDOUTS,
        options?: { minYears?: number; ties?: boolean }
    ) =>
        recordIn<MemberStandoutKind, MemberMeasureName>(
            year,
            years,
            standouts,
            (name, y) => {
                const measure = memberMeasure(name);
                const films = theirFilmsIn(y, measure.over);
                if (measure.rate && films.length < minFilms(measure)) return null;
                return measure.figure(films, member.name, membersIn(y, sources));
            },
            (name, value) => memberMeasure(name).shown(value),
            (film, y) => ({
                film,
                score: theirScoreOn(film, member.name),
                room: mean(
                    memberScoresOn(
                        film,
                        membersIn(y, sources).filter((m) => !sameName(m.name, member.name))
                    )
                ),
            }),
            options
        );
    // A kind of film they met for the first time this year, the one they
    // scored highest first, so a first is told on a good note.
    const bestScoreOn = (value: string, category: FavouriteCategory) =>
        Math.max(
            ...theirFilmsIn(year, 'scored')
                .filter((film) => categoryValuesOf(film, category).includes(value))
                .map((film) => theirScoreOn(film, member.name) ?? -Infinity)
        );
    const firsts = favourites
        .filter(
            (f) => scored.filter((films) => valuesOf(films, f.kind).has(f.subject)).length === 1
        )
        .sort(
            (a, b) =>
                bestScoreOn(b.subject, categoryOf(b.kind)) -
                bestScoreOn(a.subject, categoryOf(a.kind))
        );
    // Every year they were there gets something of its own. Failing an
    // outright record, a best on one kind of film beats one other year of it,
    // or matches their best on it, or is the first of its kind they've met.
    const standout =
        recordOf([...MEMBER_STANDOUTS, ...favourites]) ??
        recordOf(favourites, { minYears: 2 }) ??
        recordOf(favourites, { minYears: 2, ties: true }) ??
        recordOf(firsts, { minYears: 1 });
    if (!standout) return null;
    // An average of their picks leaves out a year with a single pick; say so.
    const fixed = MEMBER_STANDOUTS.find((s) => s.kind === standout.kind);
    const measure = fixed && memberMeasure(fixed.measure);
    const thin =
        measure?.over === 'picks' && measure.rate
            ? years.filter((y) => theirFilmsIn(y, 'picks').length === 1)
            : [];
    return thin.length ? { ...standout, thin } : standout;
};

// ---------------------------------------------------------------------------
// Persona: a film age and a character
// ---------------------------------------------------------------------------

/** One film toward a {@link filmAge}. */
export interface AgeInput<T> {
    item: T;
    /** Its release year. */
    released: number;
    /** Their score on it, or null for an unscored log entry. */
    score: number | null;
    /** How many years before the report's year they watched it: 0 for this year's. */
    ago: number;
}

/**
 * The year a member watched like someone who came of age in, and the age that
 * makes them: Wrapped's "listening age", for films.
 *
 * Only the films they liked most count: those they scored
 * {@link FILM_AGE}`.liked` or more, each once. The peak is the median
 * release year of those, not the mean, so one film from 1931 doesn't age
 * anyone fifteen years. The age is the report's year less the peak, plus the
 * age one comes of age at, kept within reason.
 *
 * Every film they'd scored up to the report's year counts, whenever they
 * watched it; null with fewer than `minAny` of them. The shelf is the three
 * they scored highest, ties going to the more recently watched; `liked` is
 * every one of them in that order.
 */
export const filmAge = <T>(
    inputs: AgeInput<T>[],
    reportYear: number
):
    | (Omit<FilmAge, 'shelf' | 'liked' | 'twin'> & {
          shelf: { item: T; score: number }[];
          liked: { item: T; score: number }[];
      })
    | null => {
    const liked = inputs.filter(
        (i) =>
            Number.isFinite(i.released) &&
            i.released > 1800 &&
            validScore(i.score) &&
            i.score >= FILM_AGE.liked
    );
    if (liked.length < FILM_AGE.minAny) return null;
    const used = [...liked].sort((a, b) => a.released - b.released);

    // The median: the middle film's year, or the earlier middle of an even count.
    const peakYear = used[Math.ceil(used.length / 2) - 1].released;

    // Ties go to the more recently watched, then to the nearer the peak.
    const ranked = used
        .map((input) => ({ input, score: input.score ?? 0 }))
        .sort(
            (a, b) =>
                b.score - a.score ||
                a.input.ago - b.input.ago ||
                Math.abs(a.input.released - peakYear) - Math.abs(b.input.released - peakYear)
        )
        .map(({ input, score }) => ({ item: input.item, score }));

    const released = used.map((i) => i.released);
    return {
        age: Math.min(
            FILM_AGE.max,
            Math.max(FILM_AGE.min, reportYear - peakYear + FILM_AGE.anchor)
        ),
        peakYear,
        through: reportYear,
        films: used.length,
        span: { from: Math.min(...released), to: Math.max(...released) },
        shelf: ranked.slice(0, 3),
        liked: ranked,
    };
};

/** Someone's age on a day, from a `YYYY-MM-DD` birthday; null when it doesn't parse. */
export const ageOn = (birthday: string, on: Date): number | null => {
    const [y, m, d] = birthday.split('-').map((n) => parseInt(n, 10));
    if (!y || !m || !d) return null;
    const before = on.getUTCMonth() + 1 < m || (on.getUTCMonth() + 1 === m && on.getUTCDate() < d);
    return on.getUTCFullYear() - y - (before ? 1 : 0);
};

/** The furthest from a film age an age twin may be, when nobody is it exactly. */
const TWIN_REACH = 10;

/**
 * What a twin gives up in the ranking, in years of age: a star
 * (`AGE_TWIN_STARS`) the member hadn't seen in anything, against one they
 * had (under a year, so it only settles a tie); and anyone who isn't a star,
 * against a star they'd seen.
 */
const TWIN_UNSEEN = 0.5;
const TWIN_NOT_STAR = 3;

/**
 * The actor nearest `age` on `on`, steered to stars: one of `stars` in a film
 * the member scored (a club film in `films`, or a log film in `logged`), with
 * the film they're best known from among them; failing one their age, any of
 * `stars` their age, with the film `stars` names; failing that, the nearest
 * star either way, then anyone from those films. Null when nobody is within {@link TWIN_REACH} years.
 *
 * Ranked by how far they are from `age`, plus {@link TWIN_UNSEEN} for a star
 * they hadn't seen and {@link TWIN_NOT_STAR} for anyone else, so their age
 * comes first: a star they hadn't seen who's exactly it beats one they had a
 * year off, and any star beats anyone else their age.
 *
 * Ties go to the better known by how often and how high they're billed on
 * films people have seen: each film adds its IMDb votes over their place in
 * its billing, so a lead in a famous film outweighs a bit part in one, and two
 * films outweigh one. A log film has no votes, so counts by billing alone.
 * Only the living count, and outside `stars`, only those whose birthday TMDb
 * has.
 */
export const ageTwin = (
    films: Film[],
    age: number,
    on: Date,
    {
        logged = [],
        stars = AGE_TWIN_STARS,
        personOf = getPersonDates,
    }: {
        logged?: LoggedCast[];
        stars?: AgeTwinStar[];
        personOf?: (tmdbId: number) => PersonDates | undefined;
    } = {}
): AgeTwin | null => {
    const starOf = new Map(stars.map((star) => [star.tmdbId, star]));
    const known = new Map<
        number,
        {
            name: string;
            age: number;
            profileUrl: string | null;
            weight: number;
            best: number;
            film: AgeTwin['film'];
            seen: boolean;
            star: boolean;
        }
    >();
    const credit = (tmdbId: number, face: string | null, film: AgeTwin['film'], weight: number) => {
        const star = starOf.get(tmdbId);
        const person = star ? undefined : personOf(tmdbId);
        const birthday = star?.birthday ?? person?.birthday;
        const theirs = birthday ? ageOn(birthday, on) : null;
        if (theirs === null || Math.abs(theirs - age) > TWIN_REACH) return;
        if (person?.deathday && new Date(person.deathday) <= on) return;
        const had = known.get(tmdbId);
        if (!had) {
            known.set(tmdbId, {
                name: star?.name ?? person!.name,
                age: theirs,
                profileUrl: star?.profileUrl ?? person?.profileUrl ?? face,
                weight,
                best: weight,
                film,
                seen: true,
                star: !!star,
            });
            return;
        }
        had.weight += weight;
        if (weight > had.best) Object.assign(had, { best: weight, film });
    };
    films.forEach((film) => {
        const votes = parseInt((film.imdbVotes ?? '').replace(/,/g, ''), 10) || 0;
        const world = worldFilmOf(film);
        billed(film.cast).forEach((c, place) => {
            const profile = film.personProfiles?.[c.name.trim().toLowerCase()];
            if (profile?.tmdbId === undefined) return;
            // One vote's worth more, so a film with none still counts by billing.
            credit(profile.tmdbId, profile.profileUrl ?? null, world, (votes + 1) / (place + 1));
        });
    });
    logged.forEach(({ film, cast }) =>
        billed(cast).forEach((c, place) => {
            if (c.tmdbId == null) return;
            credit(c.tmdbId, c.profileUrl ?? null, film, 1 / (place + 1));
        })
    );
    stars.forEach((star) => {
        if (known.has(star.tmdbId)) return;
        const theirs = ageOn(star.birthday, on);
        if (theirs === null || Math.abs(theirs - age) > TWIN_REACH) return;
        known.set(star.tmdbId, {
            name: star.name,
            age: theirs,
            profileUrl: star.profileUrl,
            weight: 0,
            best: 0,
            film: star.knownFor,
            seen: false,
            star: true,
        });
    });
    const cost = (c: { age: number; seen: boolean; star: boolean }) =>
        Math.abs(c.age - age) + (c.seen ? 0 : TWIN_UNSEEN) + (c.star ? 0 : TWIN_NOT_STAR);
    const top = [...known.values()].sort(
        (a, b) => cost(a) - cost(b) || b.weight - a.weight || a.name.localeCompare(b.name)
    )[0];
    return top
        ? {
              name: top.name,
              age: top.age,
              profileUrl: top.profileUrl,
              film: { title: top.film.title, year: top.film.year },
              seen: top.seen,
          }
        : null;
};

/** Parts a lead never is: a film's credits for someone playing themselves. */
const NOT_A_CHARACTER = /^(self|himself|herself|themselves)\b/i;

/**
 * A film's lead: as set by hand in `FILM_LEADS`, failing that its first
 * billed part with a character's name, with no quote. Null when the cast list
 * has none.
 */
export const leadOf = (
    film: Film
): Pick<FilmCharacter, 'name' | 'actor' | 'quote' | 'still' | 'focus'> | null => {
    const set = FILM_LEADS[film.imdbID];
    const billed = film.cast?.find(
        (c) => c.character?.trim() && !NOT_A_CHARACTER.test(c.character.trim())
    );
    const name = set?.character ?? billed?.character?.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    if (!name) return null;
    return {
        name,
        actor: set?.actor ?? billed?.name ?? null,
        quote: set?.quote ?? null,
        still: set?.still ?? null,
        focus: (set?.still && set.focus) || null,
    };
};

/** A club film in the few fields a persona slide shows of it. */
const worldFilmOf = (film: Film): WorldFilm => ({
    imdbID: film.imdbID,
    title: film.title,
    year: film.year,
    poster: film.poster,
    stills: getFilmBackdrops(film),
    isClubFilm: true,
});

/**
 * A member's character for a year: the lead of the film named for them that
 * year (`CHARACTER_FILMS`), failing that of their favourite club film of it.
 */
const characterIn = (
    year: number,
    name: string,
    sources: RetrospectiveSources,
    clubIndex: Map<string, Film>
): FilmCharacter | null => {
    const chosenId = CHARACTER_FILMS[name.toLowerCase()]?.[year];
    const characterFilm = chosenId
        ? (clubIndex.get(chosenId) ?? null)
        : (lovedAndLeast(scoresBy(clubFilmsIn(sources.films, year), name))?.loved.film ?? null);
    const lead = characterFilm && leadOf(characterFilm);
    return characterFilm && lead
        ? { film: worldFilmOf(characterFilm), ...lead, chosen: !!chosenId }
        : null;
};

/**
 * Their characters from every year of theirs through this one, earliest
 * first, each once (a character who comes round again keeps their first
 * year), numbered by where their film falls in the club's count: by watch
 * date, and one not yet screened after all that have been, in the order the
 * films are listed. Null with fewer than three.
 */
const rosterThrough = (
    year: number,
    member: TeamMember,
    sources: RetrospectiveSources,
    clubIndex: Map<string, Film>,
    coach: AgeTwin | null
): FantasyRoster | null => {
    const screened = sortByWatchDate(sources.films).map((f) => f.imdbID);
    const unscreened = sources.films.map((f) => f.imdbID).filter((id) => !screened.includes(id));
    const numbers = new Map([...screened, ...unscreened].map((id, i) => [id, i + 1]));
    const { name } = member;
    const seen = new Set<string>();
    const roster = memberYears(name, sources)
        .filter((y) => y <= year)
        .flatMap((y): RosterPick[] => {
            const character = characterIn(y, name, sources, clubIndex);
            const key = character && `${character.film.imdbID}|${character.name}`;
            if (!character || seen.has(key!)) return [];
            seen.add(key!);
            const rating = clubIndex
                .get(character.film.imdbID)
                ?.movieClubInfo?.clubRatings.find((r) => sameName(r.user, name));
            return [
                {
                    year: y,
                    number: numbers.get(character.film.imdbID) ?? 0,
                    screened: screened.includes(character.film.imdbID),
                    character,
                    score: validScore(rating?.score) ? rating!.score : null,
                },
            ];
        });
    if (roster.length < 3) return null;
    const first = clubIndex.get(roster[0].character.film.imdbID);
    const {
        name: team,
        generated,
        custom,
        naming,
    } = fantasyTeam(
        member,
        first ?? {},
        sources.members.map((m) => m.name)
    );
    return { team, generated, custom, naming, picks: roster, coach };
};

/**
 * The name a member's fantasy team is given (see `generatedTeam`), worked out
 * from the club's films alone, for the profile form to suggest: their first
 * character's film is always a club film, so their log isn't needed. Null
 * before they have a character.
 */
export const givenTeamName = (
    member: TeamMember,
    films: Film[],
    members: TeamMember[]
): string | null => {
    const sources: RetrospectiveSources = {
        films,
        watched: {},
        summaries: {},
        trophies: {},
        responses: { threads: {} },
        lists: [],
        members,
    };
    const clubIndex = new Map(films.map((f) => [f.imdbID, f]));
    for (const year of memberYears(member.name, sources)) {
        const character = characterIn(year, member.name, sources, clubIndex);
        if (character) {
            return generatedTeam(
                member.name,
                clubIndex.get(character.film.imdbID) ?? {},
                members.map((m) => m.name)
            ).name;
        }
    }
    return null;
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Every year with a club screening or a log entry in it, earliest first. These
 * are the years with a club report: a log entry alone is enough for one, on the
 * off-docket slide.
 */
export const yearsWithData = (sources: RetrospectiveSources): number[] => {
    const years = new Set<number>();
    sources.films.forEach((film) => {
        const year = clubYear(film);
        if (year !== null) years.add(year);
    });
    Object.values(sources.watched).forEach((entries) =>
        entries.forEach((entry) => {
            const year = logYear(entry);
            if (year !== null) years.add(year);
        })
    );
    return [...years].sort((a, b) => a - b);
};

export const buildClubRetrospective = (
    year: number,
    sources: RetrospectiveSources,
    now: Date = new Date()
): ClubRetrospective => {
    const films = clubFilmsIn(sources.films, year);
    const clubIndex = new Map(sources.films.map((f) => [f.imdbID, f]));
    const logged = loggedIn(year, sources, clubIndex);
    const active = sources.members.filter((member) => inClubIn(member, year));

    // Count
    const filmsBefore = clubFilmsIn(sources.films, year - 1);
    const previous = filmsBefore.length;
    const earlierYears = new Map<number, number>();
    sources.films.forEach((film) => {
        const y = clubYear(film);
        if (y !== null && y < year) earlierYears.set(y, (earlierYears.get(y) ?? 0) + 1);
    });
    // As the member deck's year-on-year: a most-since needs a few years behind
    // it, or it's only "up from last year" said grandly.
    const matched = [...earlierYears]
        .filter(([, n]) => n >= films.length)
        .reduce<number | null>((latest, [y]) => (latest === null || y > latest ? y : latest), null);
    const mostSince =
        matched === null
            ? earlierYears.size > 1
                ? ('ever' as const)
                : null
            : matched < year - 2
              ? matched
              : null;
    const yearAverage = (y: number): number | null =>
        MEASURES.score.figure(clubFilmsIn(sources.films, y), membersIn(y, sources))?.value ?? null;
    const averages = [...earlierYears.keys(), year]
        .sort((a, b) => a - b)
        .map((y) => ({ year: y, average: yearAverage(y) }))
        .filter((a): a is { year: number; average: number } => a.average !== null);
    const count: ClubRetrospective['count'] = films.length
        ? {
              films: films.length,
              minutes: minutesOf(films.filter((f) => !isPodFilm(f)).map((f) => f.runtime)),
              previousYear: previous || null,
              mostSince,
              averages,
          }
        : null;

    // Calendar
    const gaps = meetingIntervals(films);
    const longest = gaps.reduce<(typeof gaps)[number] | null>(
        (best, gap) => (gap.days > (best?.days ?? -1) ? gap : best),
        null
    );
    const calendar: ClubRetrospective['calendar'] = films.length
        ? {
              busiestMonth: busiestMonth(films.map((f) => f.parsedWatchDate.getUTCMonth()))!,
              longestGap: longest
                  ? { days: longest.days, from: films[longest.index - 1], to: longest.film }
                  : null,
              first: films[0],
              last: films[films.length - 1],
          }
        : null;

    // Places
    const releaseYears = (list: Film[]): number[] =>
        list.filter((f) => decadeOf(f.year)).map((f) => parseInt(f.year, 10));
    const averageYear = (list: Film[]): number | null => {
        const average = mean(releaseYears(list));
        return average === null ? null : Math.round(average);
    };
    const byRelease = films
        .filter((f) => decadeOf(f.year))
        .sort((a, b) => parseInt(a.year, 10) - parseInt(b.year, 10));
    const places: ClubRetrospective['places'] = byRelease.length
        ? {
              countries: categoryCounts(films, 'country'),
              languages: categoryCounts(films, 'language'),
              decades: categoryCounts(films, 'decade'),
              averageYear: averageYear(films)!,
              oldest: byRelease[0],
              newest: byRelease[byRelease.length - 1],
              previousYear: filmsBefore.length
                  ? {
                        countries: categoryCounts(filmsBefore, 'country').length,
                        averageYear: averageYear(filmsBefore),
                    }
                  : null,
          }
        : null;

    // Favourites: each member's own, side by side
    const favourites = active
        .map((member) => {
            const pair = lovedAndLeast(scoresBy(films, member.name));
            return pair ? { member, ...pair } : null;
        })
        .filter((f): f is NonNullable<typeof f> => f !== null);

    // Together: the members' average on each film, two scores or more
    const averaged = films
        .map((film) => {
            const scores = (film.movieClubInfo?.clubRatings ?? [])
                .filter((r) => validScore(r.score) && active.some((m) => sameName(m.name, r.user)))
                .map((r) => r.score as number);
            const average = scores.length >= 2 ? mean(scores) : null;
            return average === null ? null : { film: film as Film, average };
        })
        .filter((a): a is { film: Film; average: number } => a !== null)
        .sort((a, b) => b.average - a.average);
    const last = averaged[averaged.length - 1];
    const together: ClubRetrospective['together'] = averaged.length
        ? {
              loved: averaged[0],
              leastLoved: averaged.length > 1 && last.average < averaged[0].average ? last : null,
          }
        : null;

    // Selections: who picked what, in the order they first came up
    const selections: { selector: string; films: Film[] }[] = [];
    films
        .filter((f) => !isPodFilm(f))
        .forEach((film) => {
            const selector = film.movieClubInfo?.selector?.trim();
            if (!selector) return;
            const existing = selections.find((s) => sameName(s.selector, selector));
            if (existing) existing.films.push(film);
            else selections.push({ selector, films: [film] });
        });

    // Trophies
    const awarded = trophiesIn(year, sources);
    const byAward = groupTrophies(awarded);
    const byRecipient = groupByRecipient(awarded).filter((g) => g.recipient !== null);
    const trophies: ClubRetrospective['trophies'] = awarded.length
        ? {
              total: awarded.length,
              mostGiven: { award: byAward[0].award, count: byAward[0].trophies.length },
              topRecipient: byRecipient.length
                  ? {
                        recipient: byRecipient[0].recipient!,
                        count: byRecipient[0].trophies.length,
                    }
                  : null,
              trophies: awarded,
          }
        : null;

    // Off the docket
    const docketLogs = offDocketLogs(logged, sources.members);
    // In log order, so earliest watched first; the sort below is stable.
    const loggers = new Map<
        string,
        { first: LoggedFilm; members: Set<string>; owners: Set<string> }
    >();
    docketLogs.forEach(({ member, logged: l }) => {
        const film = loggers.get(l.imdbID) ?? { first: l, members: new Set(), owners: new Set() };
        film.members.add(member);
        film.owners.add(l.member);
        loggers.set(l.imdbID, film);
    });
    const sharedFilms = [...loggers.values()]
        .filter((f) => f.members.size >= 2)
        .sort((a, b) => b.members.size - a.members.size || b.owners.size - a.owners.size)
        .slice(0, SHARED_FILMS_SHOWN)
        .map(({ first, members }) => ({
            imdbID: first.imdbID,
            title: first.title ?? first.imdbID,
            poster: first.poster,
            members: [...members].sort(),
        }));
    const firstDocketYear = firstOffDocketYear(sources);
    const offDocket: ClubRetrospective['offDocket'] =
        docketLogs.length && firstDocketYear !== null && year >= firstDocketYear
            ? {
                  entries: docketLogs.length,
                  byMember: tally(docketLogs.map((d) => d.member)),
                  sharedFilms,
              }
            : null;

    // Words
    const clubReviews = clubReviewsIn(year, sources);
    const allReviews = [...clubReviews, ...logReviews(logged, sources.responses)];
    // Anyone who joined later and has since written on the year's films is
    // heard from too. The slide is the club's voices, so it needs two.
    const future = futureVoices(year, sources);
    const voices = new Set([...allReviews, ...future].map((r) => r.member));
    const words: ClubRetrospective['words'] =
        voices.size >= 2
            ? {
                  count: allReviews.length,
                  club: clubReviews.length,
                  log: allReviews.length - clubReviews.length,
                  hadLogs: logged.length > 0,
                  longest: longestReview(allReviews),
                  mostReacted: mostReactedReview(allReviews),
                  highlights: openWithAllowed(featuredReviews([...allReviews, ...future], 4)),
                  future,
              }
            : null;

    // Faces
    const faces = frequentFaces(films);

    // Reactions
    const threads = threadIndex(sources, clubIndex);
    const byKey = new Map<ReactionKey, number>();
    let total = 0;
    let topThread: { subject: ThreadSubject; count: number } | null = null;
    for (const [threadId, thread] of Object.entries(sources.responses.threads)) {
        const known = threads.get(threadId);
        if (!known || known.year !== year) continue;
        let taps = 0;
        (Object.entries(thread.reactions) as [ReactionKey, string[] | undefined][]).forEach(
            ([key, members]) => {
                const n = members?.length ?? 0;
                taps += n;
                byKey.set(key, (byKey.get(key) ?? 0) + n);
            }
        );
        total += taps;
        if (taps > (topThread?.count ?? 0)) topThread = { subject: known.subject, count: taps };
    }
    const topReaction = [...byKey.entries()].sort(
        ([a, x], [b, y]) => y - x || a.localeCompare(b)
    )[0];
    const reactions: ClubRetrospective['reactions'] =
        total > 0 && topThread
            ? { total, topReaction: { key: topReaction[0], count: topReaction[1] }, topThread }
            : null;

    return {
        year,
        inProgress: year >= now.getFullYear(),
        films,
        count,
        calendar,
        standout: films.length ? standoutIn(year, sources) : null,
        places,
        favourites: favourites.length ? favourites : null,
        together,
        selections: selections.length ? selections : null,
        popcornPods: popcornPodsIn(year, films, sources.films, now),
        trophies,
        offDocket,
        words,
        reactions,
        faces,
        themselves: playingThemselves(films),
        returning: returningFaces(
            year,
            films,
            sources.films,
            new Set((faces ?? []).map((f) => f.name.toLowerCase()))
        ),
        roster: active.filter(
            (member) => films.length > 0 || hasMemberData(year, member.name, sources)
        ),
        reports: sources.members.filter((member) => hasReport(year, member, sources)),
        guests: sources.members
            .filter((member) => !isActive(member) && !inClubIn(member, year))
            .map((member) => ({ member, films: scoresBy(films, member.name).map((s) => s.film) }))
            .filter((guest) => guest.films.length > 0),
        welcomes: welcomesIn(year, films, sources.members),
    };
};

/**
 * The year's popcorn pods: the ones we met for that year, and, in the current
 * year, any still waiting on a watch date.
 */
const popcornPodsIn = (
    year: number,
    films: FilmWithDate[],
    allFilms: Film[],
    now: Date
): ClubRetrospective['popcornPods'] => {
    const watched = films.filter((film) => film.popcornPod);
    const upcoming =
        year === now.getFullYear()
            ? allFilms.filter((film) => film.popcornPod && !film.movieClubInfo?.watchDate)
            : [];
    if (!watched.length && !upcoming.length) return null;
    const firstYear = !allFilms.some((film) => {
        const y = clubYear(film);
        return film.popcornPod && y !== null && y < year;
    });
    return { watched, upcoming, firstYear };
};

/**
 * The year's newcomers, in `club.json` order: members whose {@link CLUB_YEARS}
 * joined year it is, and anyone {@link WELCOMES} names it for.
 */
const welcomesIn = (
    year: number,
    films: FilmWithDate[],
    members: TeamMember[]
): ClubRetrospective['welcomes'] => {
    const welcomes = members.flatMap((member) => {
        const key = member.name.toLowerCase();
        const welcome = WELCOMES[key];
        if ((welcome?.year ?? CLUB_YEARS[key]?.joined) !== year) return [];
        const first =
            films.find((film) =>
                film.movieClubInfo?.clubRatings.some(
                    (r) => sameName(r.user, member.name) && validScore(r.score)
                )
            ) ?? null;
        return [{ member, line: welcome?.line ?? DEFAULT_WELCOME, first }];
    });
    return welcomes.length ? welcomes : null;
};

/** True when a member scored a club film or logged one in the year. */
const hasMemberData = (year: number, name: string, sources: RetrospectiveSources): boolean =>
    sources.films.some(
        (film) =>
            clubYear(film) === year &&
            film.movieClubInfo?.clubRatings.some(
                (r) => sameName(r.user, name) && validScore(r.score)
            )
    ) || logOf(sources.watched, name).some((entry) => logYear(entry) === year);

/**
 * True when a member has a report of their own for `year`: a current member,
 * with the club that year, who scored a club film or logged one in it. A guest
 * or past member never has one.
 */
const hasReport = (year: number, member: TeamMember, sources: RetrospectiveSources): boolean =>
    isActive(member) && inClubIn(member, year) && hasMemberData(year, member.name, sources);

/** Every year a member has a report of their own, earliest first. */
export const memberYears = (memberName: string, sources: RetrospectiveSources): number[] => {
    const member = sources.members.find((m) => sameName(m.name, memberName));
    if (!member) return [];
    return yearsWithData(sources).filter((year) => hasReport(year, member, sources));
};

/**
 * One active member's year, or null when they neither scored a club film nor
 * logged one in it. Guests and past members have no report: the members are
 * the subject, and a guest is a line on the club's closing slide.
 */
export const buildMemberRetrospective = (
    year: number,
    memberName: string,
    sources: RetrospectiveSources,
    now: Date = new Date()
): MemberRetrospective | null => {
    const member = sources.members.find((m) => sameName(m.name, memberName));
    if (!member || !hasReport(year, member, sources)) return null;
    const name = member.name;

    const yearFilms = clubFilmsIn(sources.films, year);
    const clubIndex = new Map(sources.films.map((f) => [f.imdbID, f]));
    const scoreOf = (film: Film): number | null => {
        const rating = film.movieClubInfo?.clubRatings.find((r) => sameName(r.user, name));
        return validScore(rating?.score) ? rating!.score : null;
    };

    // Their club films are the ones they scored: a screening they missed and
    // never scored isn't one they saw.
    const club = yearFilms.filter((film) => scoreOf(film) !== null);
    const log = logOf(sources.watched, name)
        .filter((entry) => logYear(entry) === year)
        .map((entry) => resolveLogged(name, entry, sources, clubIndex))
        .sort(
            (a, b) =>
                a.entry.watchDate.localeCompare(b.entry.watchDate) ||
                a.imdbID.localeCompare(b.imdbID)
        );

    const count = {
        withClub: club.length,
        onOwn: log.length,
        minutes: {
            withClub: minutesOf(club.map((f) => f.runtime)),
            onOwn: minutesOf(log.map((l) => l.runtime)),
        },
        history: clubHistory(sources.films, name, year),
    };

    // Scores
    const stats = calculateMemberStats(name, yearFilms);
    const byScore = scoresBy(club, name);
    const pair = lovedAndLeast(byScore);
    const distribution = Array.from({ length: 10 }, (_, score) => ({
        score,
        count: byScore.filter((s) => Math.min(9, Math.floor(s.score)) === score).length,
    }));
    const logScores = log.map((l) => l.entry.score).filter(validScore);
    const scores: MemberRetrospective['scores'] = pair
        ? {
              average: stats.avgGivenScore ?? mean(byScore.map((s) => s.score))!,
              count: byScore.length,
              distribution,
              highest: pair.loved,
              highestPlace: placeAmong(pair.loved.score, year, name, sources.films),
              lowest: pair.leastLoved,
              logAverage: mean(logScores),
              logCount: logScores.length,
          }
        : null;

    // Picks
    const theirPicks = yearFilms.filter(
        (film) => !isPodFilm(film) && sameName(film.movieClubInfo?.selector, name)
    );

    // Breakaway
    // Their film is, first, one where they stood furthest from the rest of the
    // room (or tied for it). Failing that, the widest gap on a film where they
    // weren't part of the majority — so a split room still counts. A film where
    // most of the room scored within a point of them never does: at 2, 2, 2, 8
    // it's the 8's film, and the 2s were with the group even though the 8 pulls
    // their "everyone else" average up.
    type Breakaway = NonNullable<MemberRetrospective['breakaway']>;
    const furthestApart: Breakaway[] = [];
    const outsideMajority: Breakaway[] = [];
    for (const film of club) {
        const ratings = film.movieClubInfo!.clubRatings.filter((r) => validScore(r.score));
        const apart = ratings.map((rating) => {
            const others = ratings.filter((r) => r !== rating).map((r) => r.score as number);
            const othersAverage = mean(others);
            return {
                rating,
                othersAverage,
                divergence: othersAverage === null ? 0 : (rating.score as number) - othersAverage,
            };
        });
        const theirs = apart.find((a) => sameName(a.rating.user, name));
        if (!theirs || theirs.othersAverage === null || !theirs.divergence) continue;
        const score = theirs.rating.score as number;
        const candidate = {
            film,
            score,
            othersAverage: theirs.othersAverage,
            divergence: theirs.divergence,
        };
        const furthest = Math.max(...apart.map((a) => Math.abs(a.divergence)));
        const alongside = ratings.filter(
            (r) => Math.abs((r.score as number) - score) <= WITH_THE_GROUP
        ).length;
        if (Math.abs(theirs.divergence) >= furthest - 1e-9) furthestApart.push(candidate);
        else if (alongside * 2 <= ratings.length) outsideMajority.push(candidate);
    }
    const widest = (candidates: Breakaway[]): Breakaway | null =>
        candidates.reduce<Breakaway | null>(
            (best, c) => (!best || Math.abs(c.divergence) > Math.abs(best.divergence) ? c : best),
            null
        );
    const breakaway = widest(furthestApart) ?? widest(outsideMajority);

    // You and the world
    // Their club score on a club film; their log's on anything else, the first
    // time they logged it this year.
    const judged = new Set<string>();
    const worldCandidates: WorldCandidate[] = [];
    club.forEach((film) => {
        judged.add(film.imdbID);
        const imdb = imdbOf(film.imdbRating);
        if (imdb === null) return;
        worldCandidates.push({
            film: {
                imdbID: film.imdbID,
                title: film.title,
                year: film.year,
                poster: film.poster,
                stills: getFilmBackdrops(film),
                isClubFilm: true,
            },
            score: scoreOf(film)!,
            imdb,
            source: 'club',
        });
    });
    log.forEach((logged) => {
        const { imdbID, title, imdbRating, entry } = logged;
        if (judged.has(imdbID) || !title || imdbRating === null || !validScore(entry.score)) return;
        judged.add(imdbID);
        worldCandidates.push({
            film: {
                imdbID,
                title,
                year: logged.year,
                poster: logged.poster,
                stills: logged.stills,
                isClubFilm: logged.isClubFilm,
            },
            score: entry.score,
            imdb: imdbRating,
            source: 'log',
        });
    });
    const world = outOfStep(worldCandidates, [pair?.loved.film.imdbID, breakaway?.film.imdbID]);

    // Log
    // Another member's log, or theirs naming someone they watched it with.
    const othersLogged = new Set([
        ...Object.entries(sources.watched)
            .filter(([owner]) => !sameName(owner, name))
            .flatMap(([, entries]) => entries.map((e) => e.imdbID)),
        ...log.filter((l) => companionsOf(l, sources.members).length).map((l) => l.imdbID),
    ]);
    const watchedByClub = new Set(
        sources.films.filter((f) => clubYear(f) !== null).map((f) => f.imdbID)
    );
    const logSlide: MemberRetrospective['log'] = log.length
        ? {
              busiestMonth: busiestMonth(
                  log.map((l) => parseInt(l.entry.watchDate.slice(5, 7), 10) - 1)
              )!,
              longestWeekStreak: longestWeekStreak(log.map((l) => l.entry.watchDate)),
              first: log[0],
              last: log[log.length - 1],
              solo: new Set(
                  log
                      .map((l) => l.imdbID)
                      .filter((id) => !othersLogged.has(id) && !watchedByClub.has(id))
              ).size,
          }
        : null;

    // Taste
    const inputs: TasteInput[] = [...club.map(tasteOfFilm), ...log.map(tasteOfLogged)];
    const genres = tally(inputs.flatMap((t) => t.genres));
    const decades = tally(inputs.map((t) => t.decade).filter((d): d is string => !!d));
    const countries = tally(inputs.map((t) => t.country).filter((c): c is string => !!c));
    const taste: MemberRetrospective['taste'] =
        genres.length || decades.length || countries.length ? { genres, decades, countries } : null;

    // People
    // Each film once: a club film they also logged is a club film, and a
    // rewatch is the same film.
    const loggedIds = new Set(log.map((l) => l.imdbID));
    const clubIds = new Set(club.map((film) => film.imdbID));
    const peopleFilms = [
        ...club.map((film) => ({
            film: worldFilmOf(film),
            withClub: true,
            score: scoreOf(film),
            credits: creditsOfClubFilm(film),
        })),
        ...[...loggedIds]
            .filter((id) => !clubIds.has(id))
            .map((id) => {
                const entries = log.filter((l) => l.imdbID === id);
                const logged = entries[0];
                // Their latest word on it, the log being earliest first.
                const score =
                    entries
                        .map((l) => l.entry.score)
                        .filter(validScore)
                        .pop() ?? null;
                const clubFilm = clubIndex.get(id);
                const summary = sources.credits?.[id] ?? findFilmSummary(id, sources.summaries);
                return {
                    film: {
                        imdbID: id,
                        title: logged.title ?? id,
                        year: logged.year,
                        poster: logged.poster,
                        stills: logged.stills,
                        isClubFilm: logged.isClubFilm,
                    },
                    withClub: false,
                    score,
                    credits: clubFilm
                        ? creditsOfClubFilm(clubFilm)
                        : summary
                          ? creditsOfSummary(summary)
                          : [],
                };
            }),
    ];
    const people =
        loggedIds.size >= PEOPLE_MIN_LOG
            ? repeatPeople(peopleFilms, mean(log.map((l) => l.entry.score).filter(validScore)))
            : null;

    // Words
    const reviews = [
        ...clubReviewsIn(year, sources).filter((r) => sameName(r.member, name)),
        ...logReviews(log, sources.responses),
    ];
    const words: MemberRetrospective['words'] = reviews.length
        ? {
              count: reviews.length,
              longest: longestReview(reviews),
              mostReacted: mostReactedReview(reviews),
              highlights: memberHighlightReviews(reviews),
              hadLogs: anyLoggedIn(year, sources),
          }
        : null;

    // Trophies
    const awarded = trophiesIn(year, sources);
    const received = awarded.filter((t) => sameName(t.recipient, name));
    const given = awarded.filter((t) => t.source === 'club' && sameName(t.awardedBy, name));
    const trophies: MemberRetrospective['trophies'] =
        received.length || given.length ? { received, given } : null;

    // Persona
    // Every film they'd scored by the end of the year, club or logged, once
    // each: the club's score where they did both, else their latest log's.
    const ageInputs: AgeInput<WorldFilm>[] = [];
    const counted = new Set<string>();
    // The log films whose cast the page fetched (see `logFilmsForPeople`).
    const loggedCasts: LoggedCast[] = [];
    sources.films.forEach((film) => {
        const watched = clubYear(film);
        const score = scoreOf(film);
        if (watched === null || watched > year || score === null) return;
        counted.add(film.imdbID);
        ageInputs.push({
            item: worldFilmOf(film),
            released: parseInt(film.year, 10),
            score,
            ago: year - watched,
        });
    });
    [...logOf(sources.watched, name)]
        .sort((a, b) => b.watchDate.localeCompare(a.watchDate))
        .forEach((entry) => {
            const watched = logYear(entry);
            if (watched === null || watched > year || !validScore(entry.score)) return;
            if (counted.has(entry.imdbID)) return;
            const logged = resolveLogged(name, entry, sources, clubIndex);
            if (!logged.title) return;
            counted.add(entry.imdbID);
            const item: WorldFilm = {
                imdbID: logged.imdbID,
                title: logged.title,
                year: logged.year,
                poster: logged.poster,
                stills: logged.stills,
                isClubFilm: logged.isClubFilm,
            };
            const cast = sources.credits?.[entry.imdbID]?.cast;
            if (cast?.length) loggedCasts.push({ film: item, cast });
            ageInputs.push({
                item,
                released: parseInt(logged.year ?? '', 10),
                score: entry.score,
                ago: year - watched,
            });
        });
    const aged = filmAge(ageInputs, year);
    // How old the twin is today, or was at the end of a year gone by, as the
    // film age is: from the films they'd scored by then, club or logged.
    const ageDay = year >= now.getFullYear() ? now : new Date(Date.UTC(year, 11, 31));
    const age: FilmAge | null = aged && {
        ...aged,
        shelf: aged.shelf.map(({ item, score }) => ({ film: item, score })),
        liked: aged.liked.map(({ item, score }) => ({ film: item, score })),
        twin: ageTwin(
            sources.films.filter((film) => counted.has(film.imdbID) && clubYear(film) !== null),
            aged.age,
            ageDay,
            { logged: loggedCasts }
        ),
    };

    const character = characterIn(year, name, sources, clubIndex);
    const roster = rosterThrough(year, member, sources, clubIndex, age?.twin ?? null);

    // Lists
    const made = sources.lists.filter(
        (list) => sameName(list.owner, name) && instantYear(list.createdAt) === year
    );

    return {
        year,
        inProgress: year >= now.getFullYear(),
        member,
        films: { club, log },
        count,
        scores,
        picks: theirPicks.length ? theirPicks : null,
        bestPick: bestPickIn(year, member, sources),
        breakaway,
        world,
        standout: memberStandoutIn(year, member, sources),
        log: logSlide,
        taste,
        people,
        words,
        trophies,
        lists: made.length ? made : null,
        persona: { age, character, roster },
        closing: {
            films: count.withClub + count.onOwn,
            averageGiven: scores?.average ?? null,
            favourite: pair?.loved ?? null,
            trophies: received.length,
        },
    };
};

/**
 * The most consecutive weeks, Monday to Sunday, with at least one of these
 * `YYYY-MM-DD` dates in each.
 */
export const longestWeekStreak = (dates: string[]): number => {
    const weeks = [
        ...new Set(
            dates
                .map((date) => {
                    const [y, m, d] = date.split('-').map((part) => parseInt(part, 10));
                    const days = Date.UTC(y, m - 1, d) / 86_400_000;
                    // 1970-01-01 was a Thursday; shifting by three puts week
                    // boundaries on Mondays.
                    return Number.isNaN(days) ? null : Math.floor((days + 3) / 7);
                })
                .filter((week): week is number => week !== null)
        ),
    ].sort((a, b) => a - b);

    let longest = 0;
    let run = 0;
    weeks.forEach((week, i) => {
        run = i > 0 && week === weeks[i - 1] + 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
    });
    return longest;
};
