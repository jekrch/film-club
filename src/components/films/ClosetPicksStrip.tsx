import { useId, useState } from 'react';
import { PlayIcon } from '@heroicons/react/24/solid';
import TrailerModal from '../common/TrailerModal';
import { useClosetPicks } from '../../hooks/useClosetPicks';
import type { ClosetVisit } from '../../types/closetPicks';
import { formatClosetVisitDate } from '../../utils/closetPicks';

interface ClosetPicksStripProps {
    imdbId: string;
    title: string;
    className?: string;
    /**
     * `panel` sets the heading as a row's details panel sets its Crew and Cast,
     * so the strip reads as one of them there.
     */
    variant?: 'page' | 'panel';
}

const HEADING_CLASSES = {
    page: 'whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400',
    panel: 'whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-slate-500',
};

/**
 * The Criterion Closet visits that took this film, as a scrollable row of
 * video cards. A guest who took a box set holding the film counts too: those
 * cards come after the ones who took the film itself, and name the set.
 *
 * A YouTube video plays in place, in the trailer's modal; a visit Criterion
 * posted only to Vimeo opens there in a new tab, since the page's policy frames
 * YouTube and nothing else. Renders nothing for a film no guest has taken.
 *
 * On a club film's page, and in the details panel of any row (a log, a list,
 * the wall), so a film reads the same wherever it is opened.
 */
const ClosetPicksStrip = ({
    imdbId,
    title,
    className = '',
    variant = 'page',
}: ClosetPicksStripProps) => {
    const picks = useClosetPicks(imdbId);
    // Several rows' panels can be open at once, each with a strip of its own.
    const headingId = useId();
    // The last video opened stays mounted after closing, so the modal can run
    // its close animation rather than vanishing.
    const [playing, setPlaying] = useState<ClosetVisit | null>(null);
    const [isPlayerOpen, setIsPlayerOpen] = useState(false);

    if (!picks) return null;
    const count = picks.visits.length;
    const boxSetOnly = picks.visits.filter((visit) => visit.via).length;

    return (
        <section className={className} aria-labelledby={headingId}>
            {playing?.youtubeKey && (
                <TrailerModal
                    isOpen={isPlayerOpen}
                    onClose={() => setIsPlayerOpen(false)}
                    trailerKey={playing.youtubeKey}
                    title={title}
                    label={`${playing.guests}’s Closet Picks`}
                />
            )}

            {/* Wraps the count under the label on a phone, where the two
                side by side would each break mid-phrase. */}
            <div className="mb-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                {variant === 'panel' ? (
                    <h6 id={headingId} className={HEADING_CLASSES.panel}>
                        Criterion Closet
                    </h6>
                ) : (
                    <h2 id={headingId} className={HEADING_CLASSES.page}>
                        Criterion Closet
                    </h2>
                )}
                <span className="text-xs text-slate-500">
                    Taken off the shelf in {count} visit{count === 1 ? '' : 's'}
                    {boxSetOnly > 0 && (
                        <>
                            {' '}
                            &middot;{' '}
                            {boxSetOnly === count
                                ? 'all in a box set'
                                : `${boxSetOnly} only in a box set`}
                        </>
                    )}
                </span>
                <span
                    className="hidden h-px flex-1 self-center bg-slate-600/40 sm:block"
                    aria-hidden="true"
                />
            </div>

            {/* Negative margins + matching padding, as on the cast strip, so the
                focus ring isn't clipped by the scroll container. */}
            <ul className="flex gap-4 overflow-x-auto pb-3 pt-1 -mx-1 -mt-1 px-1 themed-scrollbar">
                {picks.visits.map((visit) => (
                    <li key={visit.id} className="w-44 flex-shrink-0">
                        <ClosetVisitCard
                            visit={visit}
                            onPlay={() => {
                                setPlaying(visit);
                                setIsPlayerOpen(true);
                            }}
                        />
                    </li>
                ))}
            </ul>

            <p className="mt-1 text-[11px] text-slate-500">
                Counted by{' '}
                <a
                    href={picks.filmUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 transition-colors hover:text-blue-300"
                >
                    closet-picks.com
                </a>
            </p>
        </section>
    );
};

interface ClosetVisitCardProps {
    visit: ClosetVisit;
    onPlay: () => void;
}

const ClosetVisitCard = ({ visit, onPlay }: ClosetVisitCardProps) => {
    const label = `Watch ${visit.guests}’s Closet Picks${visit.via ? `, who took it only in the box set ${visit.via}` : ''}`;
    const body = (
        <>
            <span className="relative block aspect-video overflow-hidden rounded bg-slate-800 ring-1 ring-slate-600/80 shadow-md shadow-black/40">
                {visit.thumbnailUrl && (
                    <img
                        src={visit.thumbnailUrl}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
                        onError={(e) => {
                            // The slate box and the play glyph still read as a video.
                            (e.target as HTMLImageElement).style.display = 'none';
                        }}
                    />
                )}
                <span
                    className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover/card:bg-black/10"
                    aria-hidden="true"
                >
                    <PlayIcon className="h-8 w-8 text-white/80 drop-shadow transition-colors group-hover/card:text-white" />
                </span>
                {/* Indigo for a box set, as closet-picks.com marks them. The
                    guest took the set, not this film on its own. */}
                {visit.via && (
                    <span
                        className="absolute left-1.5 top-1.5 rounded-sm bg-indigo-950/85 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-indigo-200 ring-1 ring-indigo-400/40"
                        aria-hidden="true"
                    >
                        Box set only
                    </span>
                )}
            </span>
            <span className="mt-2 block text-xs font-medium leading-tight text-slate-200 line-clamp-2 transition-colors group-hover/card:text-blue-300">
                {visit.guests}
            </span>
            <span className="mt-0.5 block text-xs tabular-nums text-slate-500">
                {formatClosetVisitDate(visit.date)}
            </span>
            {visit.via && (
                <span
                    className="mt-0.5 block truncate text-xs text-indigo-200/80"
                    title={`Taken only as part of ${visit.via}`}
                >
                    <span className="text-indigo-300/60">in</span> {visit.via}
                </span>
            )}
        </>
    );

    // A named group: the rows this sits in are `group`s of their own, and a
    // plain `group-hover` here would light every card when the row is hovered.
    const cardClasses =
        'group/card block w-full rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50';

    return visit.youtubeKey ? (
        <button type="button" onClick={onPlay} className={cardClasses} aria-label={label}>
            {body}
        </button>
    ) : (
        <a
            href={visit.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cardClasses}
            aria-label={`${label} (opens in a new tab)`}
        >
            {body}
        </a>
    );
};

export default ClosetPicksStrip;
