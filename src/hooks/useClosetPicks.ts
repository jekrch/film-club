import { useEffect, useState } from 'react';
import type { ClosetPicksForFilm } from '../types/closetPicks';
import { loadClosetPicks, resolveClosetPicks } from '../utils/closetPicks';

/**
 * The Criterion Closet visits that took a film, or null while loading and for a
 * film with none. A failed load renders as none: the section is a nicety, and
 * the rest of the page shouldn't hear about it.
 */
export function useClosetPicks(imdbId: string | undefined): ClosetPicksForFilm | null {
    const [picks, setPicks] = useState<ClosetPicksForFilm | null>(null);

    useEffect(() => {
        let cancelled = false;
        setPicks(null);
        loadClosetPicks()
            .then((data) => {
                if (!cancelled) setPicks(resolveClosetPicks(data, imdbId));
            })
            .catch(() => {
                if (!cancelled) setPicks(null);
            });
        return () => {
            cancelled = true;
        };
    }, [imdbId]);

    return picks;
}
