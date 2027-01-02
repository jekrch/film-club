import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import Collapse from '../common/Collapse';
import RowFrameWash from '../common/RowFrameWash';
import MoreToggle from './MoreToggle';
import ScreeningPoster from './ScreeningPoster';
import { ShowDays, VenueMapLink } from './Showtimes';
import { CITIES } from '../../types/screenings';
import { groupByCity, type OffDocketScreening, type VenueRun } from '../../utils/screeningUtils';
import { logPathFor } from '../../utils/wallUtils';

const WASH_FADE = 'linear-gradient(to bottom, black 45%, transparent 100%)';

const creditLink = 'text-slate-300 transition-colors hover:text-blue-300';

/** A theater and when it's showing the film: just the next time until `open`. */
const VenueShowings: React.FC<{ run: VenueRun; open: boolean }> = ({
    run: { venue, days },
    open,
}) => (
    <div>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <a
                href={venue.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-200 transition-colors hover:text-blue-300"
            >
                {venue.name}
            </a>
            <VenueMapLink venue={venue} />
        </p>
        <ShowDays days={days} limit={1} brief={!open} />
    </div>
);

/**
 * A film the club never picked but somebody logged or listed: who, and the first
 * theater in each city. The rest of the theaters open on request.
 */
const OffDocketCard: React.FC<{ screening: OffDocketScreening }> = ({
    screening: { imdbID, film, wash, runs, loggedBy, lists },
}) => {
    const [expanded, setExpanded] = useState(false);
    const cities = groupByCity(runs);
    const more = runs.length - cities.length;
    const moreTimes = cities.some(
        ([, [{ days }]]) => days.length > 1 || days[0].showings.length > 1
    );
    const byline = [film.year, film.director !== 'N/A' && film.director]
        .filter(Boolean)
        .join(' · ');

    return (
        <div className="group relative overflow-hidden rounded-lg border border-slate-700/40 bg-slate-800/25 p-4">
            {/* Only as deep as the poster: clear of the showtimes, and the same
                picture however far the card opens. */}
            <div
                className="pointer-events-none absolute inset-x-0 top-0 h-36"
                style={{ maskImage: WASH_FADE, WebkitMaskImage: WASH_FADE }}
            >
                <RowFrameWash image={wash} leanRight />
            </div>
            <div className="relative flex gap-3">
                <ScreeningPoster src={film.poster} className="h-[84px] w-14" />
                <div className="min-w-0 flex-1 text-xs leading-relaxed text-slate-400">
                    <h3 className="font-serif text-base leading-snug text-slate-100">
                        {film.title}
                    </h3>
                    {byline && <p>{byline}</p>}
                    {loggedBy.length > 0 && (
                        <p>
                            Logged by{' '}
                            {loggedBy.map((name, index) => (
                                <React.Fragment key={name}>
                                    {index > 0 && ', '}
                                    <Link to={logPathFor(name, imdbID)} className={creditLink}>
                                        {name}
                                    </Link>
                                </React.Fragment>
                            ))}
                        </p>
                    )}
                    {lists.map((list) => (
                        <p key={list.id}>
                            On {list.owner}&rsquo;s list{' '}
                            <Link to={`/lists/${list.id}`} className={creditLink}>
                                {list.name}
                            </Link>
                        </p>
                    ))}
                </div>
            </div>
            {/* Keyed by city, so a change of filter fades in rather than swaps. */}
            <motion.ul
                key={cities.map(([city]) => city).join()}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
                className="relative mt-3 space-y-3"
            >
                {cities.map(([city, [first, ...rest]]) => (
                    <li key={city}>
                        <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                            {CITIES[city]}
                        </p>
                        <VenueShowings run={first} open={expanded} />
                        {rest.length > 0 && (
                            <Collapse open={expanded} innerClassName="space-y-3 pt-3">
                                {rest.map((run) => (
                                    <VenueShowings key={run.id} run={run} open />
                                ))}
                            </Collapse>
                        )}
                    </li>
                ))}
            </motion.ul>
            {(more > 0 || moreTimes) && (
                <div className="relative mt-3">
                    <MoreToggle open={expanded} onToggle={() => setExpanded((open) => !open)}>
                        {expanded
                            ? 'Show less'
                            : more > 0
                              ? `${more} more ${more === 1 ? 'theater' : 'theaters'}`
                              : 'More showtimes'}
                    </MoreToggle>
                </div>
            )}
        </div>
    );
};

export default OffDocketCard;
