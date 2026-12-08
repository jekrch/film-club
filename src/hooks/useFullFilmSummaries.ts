import { useEffect, useState } from 'react';
import { fetchFilmSummary } from '../api/filmSummaries';
import type { ListFilmSummary } from '../types/list';

/**
 * How long to wait on the summaries before going on with whichever arrived: a
 * stuck request shouldn't hold a page back for good.
 */
const PATIENCE_MS = 5000;

const NONE: Record<string, ListFilmSummary> = {};

export interface FullFilmSummaries {
    /** The whole summary of each film that has one, by id. */
    summaries: Record<string, ListFilmSummary>;
    /** Whether every film was fetched, failed, or given up on. True for none asked. */
    ready: boolean;
}

/**
 * The whole summaries, cast and crew included, of these films: the parts the
 * bundled slim index leaves out. Ready once every one has arrived or failed,
 * or after {@link PATIENCE_MS} with what had.
 */
export function useFullFilmSummaries(ids: readonly string[]): FullFilmSummaries {
    const key = ids.join(',');
    const [loaded, setLoaded] = useState<{
        key: string;
        summaries: Record<string, ListFilmSummary>;
    } | null>(null);

    useEffect(() => {
        if (!key) return;
        let live = true;
        const found: Record<string, ListFilmSummary> = {};
        const finish = () => {
            if (live) setLoaded({ key, summaries: { ...found } });
            live = false;
        };
        const timer = window.setTimeout(finish, PATIENCE_MS);
        Promise.all(
            key.split(',').map((id) =>
                fetchFilmSummary(id).then((summary) => {
                    if (summary) found[id] = summary;
                })
            )
        ).then(() => {
            window.clearTimeout(timer);
            finish();
        });
        return () => {
            live = false;
            window.clearTimeout(timer);
        };
    }, [key]);

    if (!key) return { summaries: NONE, ready: true };
    return loaded?.key === key
        ? { summaries: loaded.summaries, ready: true }
        : { summaries: NONE, ready: false };
}
