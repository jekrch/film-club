import { useEffect, useState } from 'react';

import { ensureFilmSummaries, fetchFilmSummary, findFilmSummary } from '../api/filmSummaries';
import { filmData } from '../types/film';
import { getFilmWatchUrl } from '../utils/filmUtils';
import { parseRuntime } from './clock';

/** What the watch-along screen needs to know about a film, club or logged. */
export interface WatchFilm {
    imdbID: string;
    title: string;
    year: string | null;
    poster: string | null;
    /** Seconds, or null when nobody knows. */
    runtime: number | null;
    director: string | null;
    /** Wide stills for the backdrop. */
    stills: string[];
    isClub: boolean;
    /** Where the film streams, for a club film: its own link, or a guessed Criterion Channel page. */
    watchUrl: string | null;
    /** False until a non-club film's summary has been looked for. */
    resolved: boolean;
}

/**
 * A club film from the bundle, or a logged film from the summary cache (the
 * slim index first, then its full record for the stills).
 */
export function useWatchFilm(imdbID: string): WatchFilm {
    const club = filmData.find((film) => film.imdbID === imdbID);
    const [summaryVersion, setSummaryVersion] = useState(0);
    const [stills, setStills] = useState<string[]>([]);

    useEffect(() => {
        if (club) return;
        let live = true;
        void ensureFilmSummaries([imdbID]).then(() => live && setSummaryVersion((v) => v + 1));
        void fetchFilmSummary(imdbID).then((full) => {
            if (!live || !full) return;
            setStills(full.backdropImages ?? []);
            setSummaryVersion((v) => v + 1);
        });
        return () => {
            live = false;
        };
    }, [imdbID, club]);

    if (club) {
        const curated = club.backdropImage ? [club.backdropImage] : [];
        return {
            imdbID,
            title: club.title,
            year: club.year ?? null,
            poster: club.poster ?? null,
            runtime: parseRuntime(club.runtime),
            director: club.director && club.director !== 'N/A' ? club.director : null,
            stills: [...curated, ...(club.backdropImages ?? [])],
            isClub: true,
            watchUrl: getFilmWatchUrl(club),
            resolved: true,
        };
    }

    const summary = findFilmSummary(imdbID);
    return {
        imdbID,
        title: summary?.title ?? '',
        year: summary?.year ?? null,
        poster: summary?.poster ?? null,
        runtime: parseRuntime(summary?.runtime),
        director: summary?.director && summary.director !== 'N/A' ? summary.director : null,
        stills: stills.length > 0 ? stills : (summary?.backdropImages ?? []),
        isClub: false,
        watchUrl: null,
        resolved: summaryVersion > 0,
    };
}
