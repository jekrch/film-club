/**
 * Upcoming screenings of our films at venues near the club, as
 * `.github/scripts/fetch_screenings.py` writes them to `screenings.json`.
 */

/** Where the club's members are, in the order the page lists them. */
export const CITIES = {
    'twin-cities': 'Twin Cities',
    'los-angeles': 'Los Angeles',
    durham: 'Durham & Raleigh',
} as const;

export type CityId = keyof typeof CITIES;

export const isCityId = (value: unknown): value is CityId =>
    typeof value === 'string' && Object.keys(CITIES).includes(value);

export interface VenuePhoto {
    src: string;
    /** CSS `object-position` that keeps the sign in view. */
    focus: string;
    /** The attribution an open license asks for. */
    credit?: {
        by: string;
        license: string;
        /** The page it came from. */
        source: string;
    };
}

export interface ScreeningVenue {
    name: string;
    city: CityId;
    url: string;
    address: string;
    photo?: VenuePhoto;
    /** `calendar` is read daily; `manual` is kept by hand in `screenings-manual.json`. */
    source: 'calendar' | 'manual';
}

export interface Screening {
    imdbID: string;
    /** A key of {@link ScreeningsFile.venues}. */
    venue: string;
    /** The venue's wall clock with its UTC offset, e.g. `2027-01-17T19:00:00-08:00`. */
    start: string;
    url: string;
    /** The print, usually: "35mm". */
    note?: string;
}

export interface ScreeningsFile {
    venues: Record<string, ScreeningVenue>;
    screenings: Screening[];
}
