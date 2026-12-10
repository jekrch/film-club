/**
 * `src/assets/closetPicks.json`: which Criterion Closet visits took each club
 * film, as closet-picks.com counts them. Written by
 * `.github/scripts/fetch_closet_picks.py`; see that file for how it is matched
 * and kept fresh.
 *
 * Not imported into the main bundle. Only the film page, the row details panel
 * and the almanac read it, so it loads as its own chunk the first time one
 * opens (`loadClosetPicks`).
 */

/** One visit, stored once however many club films it took. */
export interface ClosetVisitRecord {
    /** As the visit's own page titles it: "Joanna Hogg", "Cate Blanchett and Todd Field". */
    guests: string;
    /** ISO date the visit was published, e.g. `2018-02-27`. */
    date: string;
    /** YouTube video id, when Criterion's video is on YouTube. */
    youtube?: string;
    /** Vimeo video id, for the recent visits Criterion posted only there. */
    vimeo?: string;
    /** Criterion's still for a visit with no YouTube video to take one from. */
    thumb?: string;
}

/** A visit that took one film, and how. */
export interface ClosetFilmVisitRef {
    id: string;
    /** The box set the guest took, when they didn't take the film on its own. */
    via?: string;
}

export interface ClosetPicksFile {
    source: { dateModified?: string; refreshedAt?: string; version?: number };
    /**
     * By IMDb id. Null means the film has no page on closet-picks.com, which in
     * practice means Criterion never released it. A film with a page and no
     * visits is in the collection but nobody has taken it yet.
     */
    films: Record<string, { cpId: string; visits: ClosetFilmVisitRef[] } | null>;
    visits: Record<string, ClosetVisitRecord>;
}

/** One visit as the film page renders it. */
export interface ClosetVisit {
    id: string;
    guests: string;
    date: string;
    via: string | null;
    /** Played in the page's video modal when present. */
    youtubeKey: string | null;
    thumbnailUrl: string | null;
    /** Where the card goes when there is no YouTube video to play in place. */
    externalUrl: string;
}

/** Everything the film page needs for one film's closet section. */
export interface ClosetPicksForFilm {
    /** The film's page on closet-picks.com, for the credit line. */
    filmUrl: string;
    /** Direct picks before box-set ones, newest first within each. */
    visits: ClosetVisit[];
}

/** One visit ranked by how many club films it took, for the almanac. */
export interface ClosetCrossover {
    /** `via` is always null here: it belongs to each film below. */
    visit: ClosetVisit;
    /** Those taken on their own first. `via` names the box set otherwise. */
    films: { imdbId: string; via: string | null }[];
    directCount: number;
}
