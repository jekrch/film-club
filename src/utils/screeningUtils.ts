import { findFilmSummary } from '../api/filmSummaries';
import { entryFrameImage, type FrameImage } from './frameSources';
import { filmData, type Film } from '../types/film';
import type { FilmListDefinition, ListFilmSummary } from '../types/list';
import {
    isCityId,
    type CityId,
    type Screening,
    type ScreeningsFile,
    type ScreeningVenue,
} from '../types/screenings';
import type { WatchedLog } from '../types/watched';

/** One day's showings of a film at a venue. */
export interface ScreeningDay {
    /** `YYYY-MM-DD`, in the venue's time. */
    date: string;
    showings: Screening[];
}

export interface VenueRun {
    id: string;
    venue: ScreeningVenue;
    days: ScreeningDay[];
}

/**
 * Theaters the club would rather go to, first choice first. Where several of
 * these are showing something they're listed in this order, not by date.
 */
const PREFERRED = [
    'heights',
    'main-cinema',
    'trylon',
    'riverview',
    'parkway',
    'lagoon',
    'emagine-willow-creek',
    'emagine-eagan',
    'emagine-white-bear',
    'emagine-lakeville',
    'emagine-rogers',
    'amc-rosedale-14',
    'amc-inver-grove-16',
    'alamo-woodbury',
];

/**
 * Puts the preferred theaters in order among the places they already hold, so
 * theaters elsewhere stay soonest first.
 */
function byPreference<T extends { id: string }>(items: T[]): T[] {
    const rank = ({ id }: T) => PREFERRED.indexOf(id);
    const ranked = items.filter((item) => rank(item) >= 0).sort((a, b) => rank(a) - rank(b));
    return items.map((item) => (rank(item) >= 0 ? ranked.shift()! : item));
}

/** A film with at least one upcoming screening: soonest venue first, but see `PREFERRED`. */
export interface FilmScreenings {
    imdbID: string;
    runs: VenueRun[];
}

/**
 * Upcoming screenings grouped by film, then venue, then day, each in the order
 * it comes up. `city` narrows to one city.
 *
 * The file is published daily, so showings earlier today are still in it.
 */
export function groupScreenings(
    file: ScreeningsFile,
    { city = null, now = new Date() }: { city?: CityId | null; now?: Date } = {}
): FilmScreenings[] {
    const upcoming = file.screenings
        .filter(({ venue, start }) => {
            const at = file.venues[venue];
            return at && (!city || at.city === city) && Date.parse(start) > now.getTime();
        })
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

    // Maps keep insertion order, so sorting once above orders every level.
    const films = new Map<string, Map<string, Map<string, Screening[]>>>();
    for (const screening of upcoming) {
        const venues = films.get(screening.imdbID) ?? new Map<string, Map<string, Screening[]>>();
        films.set(screening.imdbID, venues);
        const days = venues.get(screening.venue) ?? new Map<string, Screening[]>();
        venues.set(screening.venue, days);
        const date = screening.start.slice(0, 10);
        days.set(date, [...(days.get(date) ?? []), screening]);
    }

    return [...films].map(([imdbID, venues]) => ({
        imdbID,
        runs: byPreference(
            [...venues].map(([id, days]) => ({
                id,
                venue: file.venues[id],
                days: [...days].map(([date, showings]) => ({ date, showings })),
            }))
        ),
    }));
}

/** A film's venues by city, keeping their order. */
export function groupByCity(runs: VenueRun[]): [CityId, VenueRun[]][] {
    const cities = new Map<CityId, VenueRun[]>();
    for (const run of runs) {
        cities.set(run.venue.city, [...(cities.get(run.venue.city) ?? []), run]);
    }
    return [...cities];
}

/**
 * `2027-01-17` → `Sun, Jan 17`. Built and formatted in UTC so the reader's own
 * time zone can't move the venue's date.
 */
export const formatScreeningDate = (date: string): string =>
    new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });

/** The wall clock as the venue prints it: `…T19:00:00-08:00` → `7:00 pm`. */
export const formatScreeningTime = (start: string): string => {
    const hour = Number(start.slice(11, 13));
    return `${hour % 12 || 12}:${start.slice(14, 16)} ${hour < 12 ? 'am' : 'pm'}`;
};

/** A Google Maps search for the venue: it opens the app on a phone. */
export const venueMapUrl = ({ name, address }: ScreeningVenue): string =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`;

/** Who put an off-docket film on the site, and where. */
export interface Attribution {
    loggedBy: string[];
    lists: FilmListDefinition[];
}

export type ClubScreening = FilmScreenings & { film: Film };
export type OffDocketScreening = FilmScreenings & {
    film: ListFilmSummary;
    /** The art its log row draws: a member's own pick, else the film's first still. */
    wash: FrameImage | null;
} & Attribution;

/**
 * Splits screenings into the club's selections and the films members logged or
 * listed on their own. A film nobody has any more (a deleted log entry, say,
 * since the last sync) is dropped.
 */
export function splitScreenings(
    screenings: FilmScreenings[],
    { watched, lists }: { watched: WatchedLog; lists: FilmListDefinition[] }
): { club: ClubScreening[]; offDocket: OffDocketScreening[] } {
    const clubFilms = new Map(filmData.map((film) => [film.imdbID, film]));
    const club: ClubScreening[] = [];
    const offDocket: OffDocketScreening[] = [];

    for (const entry of screenings) {
        const clubFilm = clubFilms.get(entry.imdbID);
        if (clubFilm) {
            club.push({ ...entry, film: clubFilm });
            continue;
        }
        const has = ({ imdbID }: { imdbID: string }) => imdbID === entry.imdbID;
        const loggedBy = Object.keys(watched).filter((name) => watched[name].some(has));
        const onLists = lists.filter((list) => list.entries.some(has));
        const film = findFilmSummary(entry.imdbID);
        if (film && (loggedBy.length > 0 || onLists.length > 0)) {
            const image = [
                ...loggedBy.map((name) => watched[name]),
                ...onLists.map((list) => list.entries),
            ]
                .map((entries) => entries.find(has)?.image)
                .find(Boolean);
            const wash = entryFrameImage({ ...film, image });
            offDocket.push({ ...entry, film, wash, loggedBy, lists: onLists });
        }
    }
    return { club, offDocket };
}

/** A theater and the club's selections playing there, soonest first. */
export interface VenueProgram {
    id: string;
    venue: ScreeningVenue;
    films: { film: Film; days: ScreeningDay[] }[];
}

/** The club's screenings turned around: by theater, soonest first, but see `PREFERRED`. */
export function groupByVenue(club: ClubScreening[]): VenueProgram[] {
    const programs = new Map<string, VenueProgram>();
    for (const { film, runs } of club) {
        for (const { id, venue, days } of runs) {
            const program = programs.get(id) ?? { id, venue, films: [] };
            programs.set(id, program);
            program.films.push({ film, days });
        }
    }
    const next = ({ days }: { days: ScreeningDay[] }) => Date.parse(days[0].showings[0].start);
    for (const { films } of programs.values()) films.sort((a, b) => next(a) - next(b));
    return byPreference([...programs.values()].sort((a, b) => next(a.films[0]) - next(b.films[0])));
}

const CITY_KEY = 'cc.screenings.city';

/** The city the reader last picked on the screenings page, or null for all. */
export function rememberedCity(): CityId | null {
    try {
        const city = localStorage.getItem(CITY_KEY);
        return isCityId(city) ? city : null;
    } catch {
        return null;
    }
}

export function rememberCity(city: CityId | null): void {
    try {
        if (city) localStorage.setItem(CITY_KEY, city);
        else localStorage.removeItem(CITY_KEY);
    } catch {
        // Only a convenience.
    }
}
