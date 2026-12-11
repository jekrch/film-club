import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { PlayIcon } from '@heroicons/react/24/solid';

import AccentCard from '../common/AccentCard';
import AnimatedHeight from '../common/AnimatedHeight';
import RowFrameWash from '../common/RowFrameWash';
import BoxSetToggle from '../common/BoxSetToggle';
import SectionHeader from '../common/SectionHeader';
import TrailerModal from '../common/TrailerModal';
import { closetPosterMotion, closetRowMotion } from '../common/closetMotion';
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
 * they took in a box set carries an indigo dot, as on the almanac.
 *
 * Reads the member's watch log as well as their club scores, so it waits for
 * the log before drawing: ranking on club scores alone and then reshuffling
 * when the log lands would move rows under the reader. A log that fails to
 * load leaves the club scores to go on. Renders nothing for a member with no
 * guest sharing at least two films.
 *
 * Box sets count unless the reader turns them off; the checkbox for that shows
 * only when one of the guests listed took a shared film in a set.
 */
const ProfileClosetTaste: React.FC<ProfileClosetTasteProps> = ({ memberName }) => {
    const data = useClosetPicksFile();
    const { log, failed } = useWatchedLog([memberName]);
    const logReady = log !== null || failed;

    const [countBoxSets, setCountBoxSets] = useState(true);

    const { withSets, direct } = useMemo(() => {
        if (!data || !logReady) return { withSets: [], direct: [] };
        const scores = memberScores(memberName, filmData, entriesFor(log, memberName));
        return {
            withSets: matchClosetTaste(data, scores),
            direct: matchClosetTaste(data, scores, { boxSets: false }),
        };
    }, [data, log, logReady, memberName]);

    // The last video opened stays mounted after closing, so the modal can run
    // its close animation rather than vanishing.
    const [playing, setPlaying] = useState<ClosetVisit | null>(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);

    // A guest with two direct picks has two picks with sets counted too, so
    // this is empty only when there's nothing to show either way.
    if (withSets.length === 0) return null;
    const hasBoxSets = withSets.some((match) => match.films.some((film) => film.via));
    const matches = countBoxSets ? withSets : direct;

    return (
        <AccentCard>
            <MotionConfig reducedMotion="user">
                {playing?.youtubeKey && (
                    <TrailerModal
                        isOpen={isPlayerOpen}
                        onClose={() => setIsPlayerOpen(false)}
                        trailerKey={playing.youtubeKey}
                        title={playing.guests}
                        label={`${playing.guests}’s Closet Picks`}
                    />
                )}

                <SectionHeader
                    as="h2"
                    title="Kindred Closets"
                    aside={
                        hasBoxSets && (
                            <BoxSetToggle checked={countBoxSets} onChange={setCountBoxSets} />
                        )
                    }
                    description={
                        <>
                            Criterion Closet guests who walked out with the most films {memberName}{' '}
                            gave a {CLOSET_TASTE_MIN_SCORE} or better. Picks via{' '}
                            <a
                                href={CLOSET_PICKS_SITE}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="whitespace-nowrap text-slate-300 transition-colors hover:text-blue-300"
                            >
                                closet-picks.com
                            </a>
                            .
                        </>
                    }
                />

                {/* Flipping the switch re-sorts in place: see closetMotion. */}
                <AnimatedHeight>
                    {matches.length === 0 && (
                        <motion.p
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="text-sm italic text-slate-500"
                        >
                            No guest took two of them on their own.
                        </motion.p>
                    )}
                    {/* Tiles, as on the almanac's closet section. */}
                    <ul className="relative grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
                        <AnimatePresence initial={false} mode="popLayout">
                            {matches.map((match) => (
                                <motion.li
                                    key={match.guests}
                                    {...closetRowMotion}
                                    className="h-full"
                                >
                                    <MatchRow
                                        match={match}
                                        memberName={memberName}
                                        onPlay={() => {
                                            setPlaying(match.visit);
                                            setIsPlayerOpen(true);
                                        }}
                                    />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                </AnimatedHeight>
            </MotionConfig>
        </AccentCard>
    );
};

interface MatchRowProps {
    match: ClosetTasteMatch;
    memberName: string;
    onPlay: () => void;
}

const MatchRow: React.FC<MatchRowProps> = ({ match, memberName, onPlay }) => {
    const { visit, films, visitCount, pickCount, directCount } = match;
    const boxSetCount = films.length - directCount;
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
        'group/video block w-28 flex-shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50 sm:w-32';

    return (
        // A tile, as on the almanac's closet section: the visit up top, the
        // films in common on a ruled strip beneath, so every tile's posters
        // start at the same edge however long the guest's name runs.
        <div className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-slate-600/30 bg-slate-700/25 transition-colors duration-200 hover:border-blue-400/30">
            {/* The guest's video still, washed in from the right as on the
                site's other film cards, brightening on hover. */}
            <RowFrameWash
                image={visit.thumbnailUrl ? { url: visit.thumbnailUrl, kind: 'still' } : null}
            />
            <div className="relative flex items-center gap-3.5 p-3 sm:gap-4">
                {/* A YouTube video plays in place; a Vimeo-only visit opens
                    there, as on the film page's strip. */}
                {visit.youtubeKey ? (
                    <button
                        type="button"
                        onClick={onPlay}
                        className={videoClasses}
                        aria-label={label}
                    >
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
                    <p className="text-[10px] font-medium uppercase tracking-[0.14em] tabular-nums text-slate-500">
                        {formatClosetVisitDate(visit.date)}
                        {visitCount > 1 && ` · ${visitCount} visits`}
                    </p>
                    <h5 className="mt-1 line-clamp-2 font-serif text-base leading-tight text-slate-100">
                        {match.guests}
                    </h5>
                    <p className="mt-1 text-xs text-slate-400">
                        <span className="tabular-nums">{pickCount}</span> picks in common
                        {/* Indigo ties the count to the dots on the box-set posters. */}
                        {boxSetCount > 0 && (
                            <span className="whitespace-nowrap text-indigo-300/80">
                                {' · '}
                                {boxSetCount === films.length ? 'all' : boxSetCount} in a box set
                            </span>
                        )}
                    </p>
                </div>
            </div>

            <ul className="relative mt-auto flex flex-wrap gap-1.5 border-t border-slate-700/50 px-3 py-3">
                <AnimatePresence initial={false} mode="popLayout">
                    {films.map((film) => (
                        <motion.li key={film.imdbId} {...closetPosterMotion}>
                            <SharedFilm film={film} memberName={memberName} />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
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

    const frame =
        'block h-12 w-8 overflow-hidden rounded shadow-sm shadow-black/40 ring-1 ring-slate-600/40 transition-transform duration-200 hover:-translate-y-0.5';

    return (
        <Link
            to={to}
            title={description}
            aria-label={description}
            className="relative block rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
        >
            {poster ? (
                <img src={poster} alt="" loading="lazy" className={`${frame} object-cover`} />
            ) : (
                <span className={`${frame} bg-slate-800`} />
            )}
            {/* A box-set pick: one quiet dot in the corner, as on the almanac. */}
            {film.via && (
                <span
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-indigo-400 ring-2 ring-slate-900"
                    aria-hidden="true"
                />
            )}
        </Link>
    );
};

export default ProfileClosetTaste;
