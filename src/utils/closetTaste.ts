import type { ClosetPicksFile, ClosetVisit } from '../types/closetPicks';
import type { Film } from '../types/film';
import type { WatchedEntry } from '../types/watched';
import { resolveClosetPicks } from './closetPicks';

/** A film counts toward a member's taste at this score or above. */
export const CLOSET_TASTE_MIN_SCORE = 7;
/** One pick in common is a coincidence; a guest needs this many to be listed. */
export const CLOSET_TASTE_MIN_SHARED = 2;
/** How many guests the profile lists. */
export const CLOSET_TASTE_LIMIT = 5;

/** A film the member scored highly that the guest took. */
export interface ClosetTasteFilm {
    imdbId: string;
    /** The member's score. */
    score: number;
    /** The box set the guest took it in, or null when they took the film itself. */
    via: string | null;
}

/** One closet guest and the films they share with a member. */
export interface ClosetTasteMatch {
    /** As closet-picks.com credits the visit: "Cate Blanchett and Todd Field". */
    guests: string;
    /**
     * Their newest visit that took a shared film, whose video the card plays.
     * `via` is always null here: it belongs to each film.
     */
    visit: ClosetVisit;
    /** How many of their visits took a shared film; more than one for a returning guest. */
    visitCount: number;
    /** Highest score first; a film taken on its own before one in a box set. */
    films: ClosetTasteFilm[];
    /** Films they took on their own rather than in a box set. */
    directCount: number;
    /**
     * What they took off the shelf that holds a shared film: each film taken
     * on its own, and each box set once however many shared films are in it.
     * What the ranking counts.
     */
    pickCount: number;
}

/**
 * Every film a member has scored, by IMDb id: their club scores, then their
 * watch log for films the club never scored with them. Where both exist the
 * club score wins, since it's the one the rest of the profile shows.
 *
 * The watch log counts here although it counts toward no club statistic: this
 * is the member's own taste, not the club's record.
 */
export function memberScores(
    memberName: string,
    films: readonly Film[],
    watched: readonly WatchedEntry[]
): Map<string, number> {
    const name = memberName.trim().toLowerCase();
    const scores = new Map<string, number>();
    for (const film of films) {
        const rating = film.movieClubInfo?.clubRatings.find(
            (r) => r.user.trim().toLowerCase() === name
        );
        if (typeof rating?.score === 'number') scores.set(film.imdbID, rating.score);
    }
    for (const entry of watched) {
        if (typeof entry.score === 'number' && !scores.has(entry.imdbID)) {
            scores.set(entry.imdbID, entry.score);
        }
    }
    return scores;
}

interface Options {
    minScore?: number;
    minShared?: number;
    limit?: number;
    /** False to count only films taken on their own, leaving box sets out. */
    boxSets?: boolean;
}

/**
 * The closet guests whose picks share the most films a member scored
 * {@link CLOSET_TASTE_MIN_SCORE} or above.
 *
 * Ranked by picks in common, where a box set is one pick: a guest who took
 * one Bergman set holding three of the member's favorites made one choice,
 * not three, and shouldn't outrank a guest who chose two of them one by one.
 * The set's films are all still listed. Then by films taken on their own, then
 * by films shared, then by the member's total score on them, so of two guests
 * otherwise level the one sharing the member's favorites comes first.
 *
 * A guest who visited twice is one guest, with the picks of both visits.
 *
 * With `boxSets: false` a film taken only inside a set doesn't count, and a
 * guest who shares nothing else drops out.
 */
export function matchClosetTaste(
    data: ClosetPicksFile,
    scores: ReadonlyMap<string, number>,
    {
        minScore = CLOSET_TASTE_MIN_SCORE,
        minShared = CLOSET_TASTE_MIN_SHARED,
        limit = CLOSET_TASTE_LIMIT,
        boxSets = true,
    }: Options = {}
): ClosetTasteMatch[] {
    const byGuests = new Map<
        string,
        { visits: Map<string, ClosetVisit>; films: Map<string, ClosetTasteFilm> }
    >();

    scores.forEach((score, imdbId) => {
        if (score < minScore) return;
        for (const visit of resolveClosetPicks(data, imdbId)?.visits ?? []) {
            if (!boxSets && visit.via) continue;
            let guest = byGuests.get(visit.guests);
            if (!guest) {
                guest = { visits: new Map(), films: new Map() };
                byGuests.set(visit.guests, guest);
            }
            guest.visits.set(visit.id, { ...visit, via: null });
            // Taken on its own on any visit beats taken in a set on another.
            const prior = guest.films.get(imdbId);
            if (!prior || (prior.via && !visit.via)) {
                guest.films.set(imdbId, { imdbId, score, via: visit.via });
            }
        }
    });

    const matches: ClosetTasteMatch[] = [];
    byGuests.forEach(({ visits, films }, guests) => {
        const shared = [...films.values()].sort(
            (a, b) =>
                b.score - a.score ||
                Number(!!a.via) - Number(!!b.via) ||
                a.imdbId.localeCompare(b.imdbId)
        );
        const newest = [...visits.values()].sort(
            (a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id)
        )[0];
        const directCount = shared.filter((film) => !film.via).length;
        const boxSets = new Set(shared.flatMap((film) => (film.via ? [film.via] : [])));
        const pickCount = directCount + boxSets.size;
        if (pickCount < minShared) return;
        matches.push({
            guests,
            visit: newest,
            visitCount: visits.size,
            films: shared,
            directCount,
            pickCount,
        });
    });

    return matches
        .sort(
            (a, b) =>
                b.pickCount - a.pickCount ||
                b.directCount - a.directCount ||
                b.films.length - a.films.length ||
                scoreTotal(b) - scoreTotal(a) ||
                b.visit.date.localeCompare(a.visit.date) ||
                a.guests.localeCompare(b.guests)
        )
        .slice(0, limit);
}

const scoreTotal = (match: ClosetTasteMatch): number =>
    match.films.reduce((sum, film) => sum + film.score, 0);
