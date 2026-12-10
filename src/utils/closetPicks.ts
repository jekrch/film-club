import type { ClosetPicksFile, ClosetPicksForFilm, ClosetVisit } from '../types/closetPicks';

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
        const youtubeKey = record.youtube ?? null;
        visits.push({
            id: ref.id,
            guests: record.guests,
            date: record.date,
            via: ref.via ?? null,
            youtubeKey,
            thumbnailUrl: youtubeKey
                ? `https://i.ytimg.com/vi/${youtubeKey}/mqdefault.jpg`
                : (record.thumb ?? null),
            externalUrl: youtubeKey
                ? `https://www.youtube.com/watch?v=${youtubeKey}`
                : record.vimeo
                  ? `https://vimeo.com/${record.vimeo}`
                  : `${CLOSET_PICKS_SITE}/visits/${ref.id}/`,
        });
    }
    if (visits.length === 0) return null;

    // ISO dates sort as strings; the id breaks a same-day tie the same way
    // every time.
    visits.sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
    return { filmUrl: `${CLOSET_PICKS_SITE}/films/${film.cpId}/`, visits };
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

/**
 * The closet picks file, loaded once. A dynamic import, so the file is its own
 * chunk rather than bytes in the bundle every page pays for.
 */
export function loadClosetPicks(): Promise<ClosetPicksFile> {
    if (!loading) {
        loading = import('../assets/closetPicks.json')
            .then((module) => (module.default ?? module) as ClosetPicksFile)
            .catch((error) => {
                // Let the next film page try again rather than caching a failure.
                loading = null;
                throw error;
            });
    }
    return loading;
}
