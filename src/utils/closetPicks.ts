import type {
    ClosetCrossover,
    ClosetPicksFile,
    ClosetPicksForFilm,
    ClosetVisit,
    ClosetVisitRecord,
} from '../types/closetPicks';

export const CLOSET_PICKS_SITE = 'https://closet-picks.com';

/**
 * One film's closet visits, newest first, or null when there are none to show:
 * not on closet-picks.com, or in the collection but never taken.
 */
export function resolveClosetPicks(
    data: ClosetPicksFile,
    imdbId: string | undefined
): ClosetPicksForFilm | null {
    const film = imdbId ? data.films[imdbId] : null;
    if (!film) return null;

    const visits: ClosetVisit[] = [];
    for (const ref of film.visits) {
        const record = data.visits[ref.id];
        if (!record) continue;
        visits.push(toClosetVisit(ref.id, record, ref.via ?? null));
    }
    if (visits.length === 0) return null;

    // Guests who took the film itself first, then the ones who took it inside
    // a box set; newest first within each. ISO dates sort as strings, and the
    // id breaks a same-day tie the same way every time.
    visits.sort(
        (a, b) =>
            Number(!!a.via) - Number(!!b.via) ||
            b.date.localeCompare(a.date) ||
            Number(b.id) - Number(a.id)
    );
    return { filmUrl: `${CLOSET_PICKS_SITE}/films/${film.cpId}/`, visits };
}

/**
 * Whether any visit on file took the film, on its own or in a box set: the
 * same test that decides whether its row and page show a strip, which is what
 * the logs' closet filter narrows to.
 */
export function hasClosetPicks(data: ClosetPicksFile, imdbId: string | undefined): boolean {
    const film = imdbId ? data.films[imdbId] : null;
    return !!film && film.visits.some((ref) => !!data.visits[ref.id]);
}

/** A visit's record as a card renders it: where its thumbnail and video are. */
function toClosetVisit(id: string, record: ClosetVisitRecord, via: string | null): ClosetVisit {
    const youtubeKey = record.youtube ?? null;
    return {
        id,
        guests: record.guests,
        date: record.date,
        via,
        youtubeKey,
        thumbnailUrl: youtubeKey
            ? `https://i.ytimg.com/vi/${youtubeKey}/mqdefault.jpg`
            : (record.thumb ?? null),
        externalUrl: youtubeKey
            ? `https://www.youtube.com/watch?v=${youtubeKey}`
            : record.vimeo
              ? `https://vimeo.com/${record.vimeo}`
              : `${CLOSET_PICKS_SITE}/visits/${id}/`,
    };
}

/**
 * Every closet visit that took any of the given films, most films first, for
 * the almanac. A film taken inside a box set counts as much as one taken on its
 * own, since the guest still carried it out; more direct picks breaks a tie,
 * then the newer visit. Each visit's films keep the order they were given in,
 * those it took on their own first.
 *
 * Only the club's films should be passed: the file also holds films members
 * logged or listed, which aren't the club's to claim.
 *
 * With `boxSets: false` only films taken on their own count.
 */
export function rankClosetCrossovers(
    data: ClosetPicksFile,
    imdbIds: readonly string[],
    { boxSets = true }: { boxSets?: boolean } = {}
): ClosetCrossover[] {
    const byVisit = new Map<string, ClosetCrossover['films']>();
    for (const imdbId of imdbIds) {
        for (const ref of data.films[imdbId]?.visits ?? []) {
            if (!data.visits[ref.id]) continue;
            if (!boxSets && ref.via) continue;
            const films = byVisit.get(ref.id) ?? [];
            // A film listed twice under one visit (on its own and in a set)
            // is still one film.
            if (films.some((film) => film.imdbId === imdbId)) continue;
            films.push({ imdbId, via: ref.via ?? null });
            byVisit.set(ref.id, films);
        }
    }

    const ranked: ClosetCrossover[] = [];
    byVisit.forEach((films, id) => {
        const direct = films.filter((film) => !film.via);
        ranked.push({
            visit: toClosetVisit(id, data.visits[id], null),
            films: [...direct, ...films.filter((film) => film.via)],
            directCount: direct.length,
        });
    });
    ranked.sort(
        (a, b) =>
            b.films.length - a.films.length ||
            b.directCount - a.directCount ||
            b.visit.date.localeCompare(a.visit.date) ||
            Number(b.visit.id) - Number(a.visit.id)
    );
    return ranked;
}

/**
 * `2018-02-27` → `Feb 2018`. Formatted in UTC because the string is a calendar
 * date, not an instant: read in the club's own zone it would be the evening
 * before, and a visit on the first of a month would land in the previous one.
 */
export function formatClosetVisitDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-').map(Number);
    if (!year || !month) return isoDate;
    return new Date(Date.UTC(year, month - 1, day || 1)).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });
}

let loading: Promise<ClosetPicksFile> | null = null;
let loaded: ClosetPicksFile | null = null;

/**
 * The file if it has already loaded, else null. Lets a row's details panel
 * draw its strip on the render it opens with, so the open animation measures
 * the panel with the strip in it rather than clipping it and then jumping.
 */
export function peekClosetPicks(): ClosetPicksFile | null {
    return loaded;
}

/**
 * The closet picks file, loaded once. A dynamic import, so the file is its own
 * chunk rather than bytes in the bundle every page pays for.
 */
export function loadClosetPicks(): Promise<ClosetPicksFile> {
    if (!loading) {
        loading = import('../assets/closetPicks.json')
            .then((module) => {
                loaded = (module.default ?? module) as ClosetPicksFile;
                return loaded;
            })
            .catch((error) => {
                // Let the next film page try again rather than caching a failure.
                loading = null;
                throw error;
            });
    }
    return loading;
}
