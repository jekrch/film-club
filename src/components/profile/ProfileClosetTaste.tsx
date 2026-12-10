import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayIcon } from '@heroicons/react/24/solid';
import { ArchiveBoxIcon } from '@heroicons/react/24/outline';

import AccentCard from '../common/AccentCard';
import TrailerModal from '../common/TrailerModal';
import { findFilmSummary } from '../../api/filmSummaries';
import { useClosetPicksFile } from '../../hooks/useClosetPicks';
import { entriesFor, useWatchedLog } from '../../hooks/useWatchedLog';
import type { ClosetVisit } from '../../types/closetPicks';
import { filmData } from '../../types/film';
import { CLOSET_PICKS_SITE, formatClosetVisitDate } from '../../utils/closetPicks';
import {
    CLOSET_TASTE_MIN_SCORE,
    matchClosetTaste,
    memberScores,
    type ClosetTasteFilm,
    type ClosetTasteMatch,
} from '../../utils/closetTaste';
import { watchedPathFor, watchedRowId } from '../../utils/watchedUtils';

interface ProfileClosetTasteProps {
    memberName: string;
}

const clubFilms = new Map(filmData.map((film) => [film.imdbID, film]));

/**
 * The Criterion Closet guests whose picks share the most films this member
 * scored 7 or higher, each with their video and the films in common. A film
 * they took in a box set has an indigo frame, as on the film page's strip.
 *
 * Reads the member's watch log as well as their club scores, so it waits for
 * the log before drawing: ranking on club scores alone and then reshuffling
 * when the log lands would move rows under the reader. A log that fails to
 * load leaves the club scores to go on. Renders nothing for a member with no
 * guest sharing at least two films.
 */
const ProfileClosetTaste: React.FC<ProfileClosetTasteProps> = ({ memberName }) => {
    const data = useClosetPicksFile();
    const { log, failed } = useWatchedLog([memberName]);
    const logReady = log !== null || failed;

    const matches = useMemo(() => {
        if (!data || !logReady) return [];
        const scores = memberScores(memberName, filmData, entriesFor(log, memberName));
        return matchClosetTaste(data, scores);
    }, [data, log, logReady, memberName]);

    // The last video opened stays mounted after closing, so the modal can run
    // its close animation rather than vanishing.
    const [playing, setPlaying] = useState<ClosetVisit | null>(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);

    if (matches.length === 0) return null;

    return (
        <AccentCard className="mb-12">
            {playing?.youtubeKey && (
                <TrailerModal
                    isOpen={isPlayerOpen}
                    onClose={() => setIsPlayerOpen(false)}
                    trailerKey={playing.youtubeKey}
                    title={playing.guests}
                    label={`${playing.guests}’s Closet Picks`}
                />
            )}

            <div className="mb-2 flex items-center gap-x-3">
                <ArchiveBoxIcon className="h-5 w-5 text-indigo-300/80" aria-hidden="true" />
                <h4 className="text-xl font-bold text-slate-100">Kindred Closets</h4>
                <span className="h-px flex-grow bg-slate-700/60" />
            </div>
            <p className="mb-6 text-sm text-slate-400">
                Criterion Closet guests whose picks share the most films {memberName} scored{' '}
                {CLOSET_TASTE_MIN_SCORE} or higher. A box set counts as one pick.
            </p>

            <ul className="space-y-2">
                {matches.map((match) => (
                    <li key={match.guests}>
                        <MatchRow
                            match={match}
                            memberName={memberName}
                            onPlay={() => {
                                setPlaying(match.visit);
                                setIsPlayerOpen(true);
                            }}
                        />
                    </li>
                ))}
            </ul>

            <p className="mt-3 text-[11px] text-slate-500">
                Counted by{' '}
                <a
                    href={CLOSET_PICKS_SITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 transition-colors hover:text-blue-300"
                >
                    closet-picks.com
                </a>
            </p>
        </AccentCard>
    );
};

interface MatchRowProps {
    match: ClosetTasteMatch;
    memberName: string;
    onPlay: () => void;
}

const MatchRow: React.FC<MatchRowProps> = ({ match, memberName, onPlay }) => {
    const { visit, films, visitCount, pickCount } = match;
    const label = `Watch ${match.guests}’s Closet Picks`;
    const thumb = (
        <span className="relative block aspect-video overflow-hidden rounded bg-slate-800 ring-1 ring-slate-600/80 shadow-md shadow-black/40">
            {visit.thumbnailUrl && (
                <img
                    src={visit.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover/video:scale-105"
                    onError={(e) => {
                        // The slate box and the play glyph still read as a video.
                        e.currentTarget.style.display = 'none';
                    }}
                />
            )}
            <span
                className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/video:bg-black/10"
                aria-hidden="true"
            >
                <PlayIcon className="h-7 w-7 text-white/80 drop-shadow transition-colors group-hover/video:text-white" />
            </span>
        </span>
    );
    const videoClasses =
        'group/video block w-28 flex-shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50 sm:w-40';

    return (
        <div className="flex items-start gap-3 rounded-xl border border-slate-600/30 bg-slate-700/25 p-3 sm:gap-4">
            {/* A YouTube video plays in place; a Vimeo-only visit opens there,
                as on the film page's strip. */}
            {visit.youtubeKey ? (
                <button type="button" onClick={onPlay} className={videoClasses} aria-label={label}>
                    {thumb}
                </button>
            ) : (
                <a
                    href={visit.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={videoClasses}
                    aria-label={`${label} (opens in a new tab)`}
                >
                    {thumb}
                </a>
            )}

            <div className="min-w-0 flex-1">
                <h5 className="font-medium leading-tight text-slate-200 line-clamp-2">
                    {match.guests}
                </h5>
                <p className="mt-0.5 text-xs text-slate-500">
                    <span className="tabular-nums">{pickCount}</span> picks in common
                    {films.length > pickCount && (
                        <>
                            , <span className="tabular-nums">{films.length}</span> films
                        </>
                    )}
                    {' · '}
                    <span className="tabular-nums">{formatClosetVisitDate(visit.date)}</span>
                    {visitCount > 1 && ` · ${visitCount} visits`}
                </p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                    {films.map((film) => (
                        <li key={film.imdbId}>
                            <SharedFilm film={film} memberName={memberName} />
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
};

/**
 * A shared film's poster, linking to its page when the club watched it and to
 * the member's log row when they watched it on their own.
 */
const SharedFilm: React.FC<{ film: ClosetTasteFilm; memberName: string }> = ({
    film,
    memberName,
}) => {
    const clubFilm = clubFilms.get(film.imdbId);
    const summary = clubFilm ? undefined : findFilmSummary(film.imdbId);
    const title = clubFilm?.title ?? summary?.title ?? film.imdbId;
    const rawPoster = clubFilm?.poster ?? summary?.poster ?? null;
    const poster = rawPoster && rawPoster !== 'N/A' ? rawPoster : null;
    const to = clubFilm
        ? `/films/${film.imdbId}`
        : `${watchedPathFor(memberName)}#${watchedRowId(film.imdbId)}`;
    const description = `${title}: ${memberName} gave it ${film.score}${
        film.via ? `; taken in the box set ${film.via}` : ''
    }`;

    // Indigo for a box set, as the film page's strip marks them.
    const frame = `block h-12 w-8 overflow-hidden rounded shadow-sm shadow-black/40 ring-1 transition-transform duration-200 hover:-translate-y-0.5 ${
        film.via ? 'ring-indigo-400/60' : 'ring-slate-600/40'
    }`;

    return (
        <Link
            to={to}
            title={description}
            aria-label={description}
            className="block rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
        >
            {poster ? (
                <img src={poster} alt="" loading="lazy" className={`${frame} object-cover`} />
            ) : (
                <span className={`${frame} bg-slate-800`} />
            )}
        </Link>
    );
};

export default ProfileClosetTaste;
