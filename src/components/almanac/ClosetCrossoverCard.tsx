import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { PlayIcon } from '@heroicons/react/24/solid';
import { Film } from '../../types/film';
import type { ClosetCrossover, ClosetVisit } from '../../types/closetPicks';
import { useClosetPicksFile } from '../../hooks/useClosetPicks';
import {
    CLOSET_PICKS_SITE,
    formatClosetVisitDate,
    rankClosetCrossovers,
} from '../../utils/closetPicks';
import AccentCard from '../common/AccentCard';
import AnimatedHeight from '../common/AnimatedHeight';
import BoxSetToggle from '../common/BoxSetToggle';
import TrailerModal from '../common/TrailerModal';
import { closetPosterMotion, closetRowMotion } from '../common/closetMotion';
import FilmPosterThumb from './FilmPosterThumb';

/** How many visits the section shows. */
const CLOSET_CROSSOVER_LIMIT = 6;

interface ClosetCrossoverCardProps {
    films: Film[];
    className?: string;
}

/**
 * The Criterion Closet visits that took the most club films: each guest's video,
 * and the posters of the club films they carried out. A film taken only inside
 * a box set counts, and is marked as such, as on the film page's strip.
 *
 * The closet file is its own chunk, so the section renders nothing until it has
 * loaded, and nothing if it fails to. It sits last on the page, so arriving late
 * moves nothing but the footer.
 *
 * Box sets count unless the reader turns them off.
 */
const ClosetCrossoverCard: React.FC<ClosetCrossoverCardProps> = ({ films, className }) => {
    const data = useClosetPicksFile();
    // The last video opened stays mounted after closing, so the modal can run
    // its close animation rather than vanishing.
    const [playing, setPlaying] = useState<ClosetVisit | null>(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);
    const [countBoxSets, setCountBoxSets] = useState(true);

    const filmsById = useMemo(() => new Map(films.map((film) => [film.imdbID, film])), [films]);
    const { withSets, direct } = useMemo(() => {
        if (!data) return { withSets: [], direct: [] };
        const ids = Array.from(filmsById.keys());
        return {
            withSets: rankClosetCrossovers(data, ids),
            direct: rankClosetCrossovers(data, ids, { boxSets: false }),
        };
    }, [data, filmsById]);

    if (withSets.length === 0) return null;
    const hasBoxSets = withSets.some((crossover) => crossover.directCount < crossover.films.length);
    const ranked = countBoxSets ? withSets : direct;
    const shown = ranked.slice(0, CLOSET_CROSSOVER_LIMIT);

    return (
        <AccentCard className={className}>
            <MotionConfig reducedMotion="user">
                {playing?.youtubeKey && (
                    <TrailerModal
                        isOpen={isPlayerOpen}
                        onClose={() => setIsPlayerOpen(false)}
                        trailerKey={playing.youtubeKey}
                        title={`${playing.guests}’s Closet Picks`}
                        label={`${playing.guests}’s Closet Picks`}
                    />
                )}

                <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h4 className="font-serif text-2xl italic text-slate-100">
                        Criterion Closet Crossover
                    </h4>
                    <span
                        className="h-px flex-grow self-center bg-slate-700/60"
                        aria-hidden="true"
                    />
                    <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
                        <span className="mr-1 font-serif text-sm normal-case tracking-normal tabular-nums text-slate-300">
                            {ranked.length}
                        </span>
                        visit{ranked.length !== 1 ? 's' : ''} took a club film
                    </span>
                </div>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <p className="text-sm text-slate-400">
                        Guests who walked out with the most films the club has watched.
                    </p>
                    {hasBoxSets && (
                        <BoxSetToggle checked={countBoxSets} onChange={setCountBoxSets} />
                    )}
                </div>

                {/* Flipping the switch re-sorts in place: see closetMotion. */}
                <AnimatedHeight>
                    <ol className="relative grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
                        <AnimatePresence initial={false} mode="popLayout">
                            {shown.map((crossover) => (
                                <motion.li key={crossover.visit.id} {...closetRowMotion}>
                                    <CrossoverRow
                                        crossover={crossover}
                                        filmsById={filmsById}
                                        onPlay={() => {
                                            setPlaying(crossover.visit);
                                            setIsPlayerOpen(true);
                                        }}
                                    />
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ol>
                </AnimatedHeight>

                <p className="mt-5 text-[11px] text-slate-500">
                    Picks via{' '}
                    <a
                        href={CLOSET_PICKS_SITE}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-400 transition-colors hover:text-blue-300"
                    >
                        closet-picks.com
                    </a>
                </p>
            </MotionConfig>
        </AccentCard>
    );
};

interface CrossoverRowProps {
    crossover: ClosetCrossover;
    filmsById: Map<string, Film>;
    onPlay: () => void;
}

const CrossoverRow: React.FC<CrossoverRowProps> = ({ crossover, filmsById, onPlay }) => {
    const { visit, films, directCount } = crossover;
    const boxSetCount = films.length - directCount;
    const label = `Watch ${visit.guests}’s Closet Picks`;

    const thumb = (
        <span className="relative block aspect-video overflow-hidden rounded bg-slate-800 ring-1 ring-slate-600/80 shadow-md shadow-black/40">
            {visit.thumbnailUrl && (
                <img
                    src={visit.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover/visit:scale-105"
                    onError={(e) => {
                        // The slate box and the play glyph still read as a video.
                        (e.target as HTMLImageElement).style.display = 'none';
                    }}
                />
            )}
            <span
                className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/visit:bg-black/10"
                aria-hidden="true"
            >
                <PlayIcon className="h-7 w-7 text-white/80 drop-shadow transition-colors group-hover/visit:text-white" />
            </span>
        </span>
    );
    const thumbClasses =
        'group/visit block w-28 flex-shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50 sm:w-36';

    return (
        <div className="flex items-start gap-3 sm:gap-4">
            {visit.youtubeKey ? (
                <button type="button" onClick={onPlay} className={thumbClasses} aria-label={label}>
                    {thumb}
                </button>
            ) : (
                <a
                    href={visit.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={thumbClasses}
                    aria-label={`${label} (opens in a new tab)`}
                >
                    {thumb}
                </a>
            )}

            <div className="min-w-0 flex-1">
                <p className="font-serif text-base leading-tight text-slate-100 line-clamp-2">
                    {visit.guests}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                    <span className="tabular-nums">{films.length}</span> club film
                    {films.length !== 1 ? 's' : ''}
                    {/* Indigo ties the count to the posters' box-set underline. */}
                    {boxSetCount > 0 && (
                        <span className="whitespace-nowrap text-indigo-300/70">
                            {' · '}
                            {boxSetCount === films.length ? 'all' : boxSetCount} in a box set
                        </span>
                    )}
                    <span className="whitespace-nowrap tabular-nums">
                        {' · '}
                        {formatClosetVisitDate(visit.date)}
                    </span>
                </p>
                <ul className="relative mt-2 flex flex-wrap gap-1.5">
                    <AnimatePresence initial={false} mode="popLayout">
                        {films.map(({ imdbId, via }) => {
                            const film = filmsById.get(imdbId);
                            if (!film) return null;
                            const name = `${film.title} (${film.year})`;
                            return (
                                <motion.li key={imdbId} {...closetPosterMotion}>
                                    <Link
                                        to={`/films/${imdbId}`}
                                        title={via ? `${name}, in ${via}` : name}
                                        aria-label={via ? `${name}, in the box set ${via}` : name}
                                        className="block rounded transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
                                    >
                                        <FilmPosterThumb film={film} />
                                        <span
                                            className={`mt-1 block h-0.5 rounded-full ${
                                                via ? 'bg-indigo-400/70' : 'bg-transparent'
                                            }`}
                                            aria-hidden="true"
                                        />
                                    </Link>
                                </motion.li>
                            );
                        })}
                    </AnimatePresence>
                </ul>
            </div>
        </div>
    );
};

export default ClosetCrossoverCard;
