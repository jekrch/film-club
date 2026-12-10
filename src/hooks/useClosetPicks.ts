import { useEffect, useMemo, useState } from 'react';
import type { ClosetPicksFile, ClosetPicksForFilm } from '../types/closetPicks';
import { loadClosetPicks, peekClosetPicks, resolveClosetPicks } from '../utils/closetPicks';

/**
 * The whole closet picks file, or null until it has loaded. Synchronous once it
 * has loaded anywhere on the page. A failed load stays null: every section
 * built on it is a nicety, and the rest of the page shouldn't hear about it.
 *
 * `enabled` false holds off the fetch, for a page that only needs the file once
 * a control that uses it comes into view. One already loaded is returned anyway.
 */
export function useClosetPicksFile(enabled = true): ClosetPicksFile | null {
    const [data, setData] = useState<ClosetPicksFile | null>(peekClosetPicks);

    useEffect(() => {
        if (data || !enabled) return;
        let cancelled = false;
        loadClosetPicks()
            .then((file) => {
                if (!cancelled) setData(file);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [data, enabled]);

    return data;
}

/**
 * The Criterion Closet visits that took a film, or null while loading and for a
 * film with none. Only the first strip of a visit waits for the file.
 */
export function useClosetPicks(imdbId: string | undefined): ClosetPicksForFilm | null {
    const data = useClosetPicksFile();
    return useMemo(() => (data ? resolveClosetPicks(data, imdbId) : null), [data, imdbId]);
}
