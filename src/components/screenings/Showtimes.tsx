import React, { useState } from 'react';
import { MapPinIcon } from '@heroicons/react/24/outline';
import { AnimatePresence, motion } from 'framer-motion';
import AnimatedHeight from '../common/AnimatedHeight';
import Collapse from '../common/Collapse';
import MoreToggle from './MoreToggle';
import { CITIES, type ScreeningVenue } from '../../types/screenings';
import {
    formatScreeningDate,
    formatScreeningTime,
    venueMapUrl,
    type ScreeningDay,
    type VenueRun,
} from '../../utils/screeningUtils';

/** A venue's street address, opening a map. */
export const VenueMapLink: React.FC<{ venue: ScreeningVenue }> = ({ venue }) => (
    <a
        href={venueMapUrl(venue)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Map to ${venue.name}, ${venue.address}`}
        className="inline-flex items-center gap-1 text-xs text-slate-400 transition-colors hover:text-blue-300"
    >
        <MapPinIcon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
        {venue.address.split(',')[0]}
    </a>
);

/** One day's times. `brief` keeps only the first, and the others fade in and out. */
const ShowDay: React.FC<{ day: ScreeningDay; brief?: boolean }> = ({
    day: { date, showings },
    brief = false,
}) => (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-x-2 text-sm">
        <span className="tabular-nums text-slate-400">{formatScreeningDate(date)}</span>
        <span className="relative flex flex-wrap gap-x-3 gap-y-1">
            <AnimatePresence mode="popLayout" initial={false}>
                {(brief ? showings.slice(0, 1) : showings).map((showing) => (
                    <motion.a
                        key={`${showing.start} ${showing.url}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        href={showing.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="whitespace-nowrap tabular-nums text-blue-400 transition-colors hover:text-blue-300"
                    >
                        {formatScreeningTime(showing.start)}
                        {showing.note && (
                            <span className="ml-1 text-xs text-slate-400">{showing.note}</span>
                        )}
                    </motion.a>
                ))}
            </AnimatePresence>
        </span>
    </li>
);

interface ShowDaysProps {
    days: ScreeningDay[];
    /** Days shown before the rest fold. */
    limit: number;
    /** Only the very next showing, until the caller opens it up. */
    brief?: boolean;
}

/** A film's dates at one venue, each time linking to its tickets. Long runs fold. */
export const ShowDays: React.FC<ShowDaysProps> = ({ days, limit, brief = false }) => {
    const [expanded, setExpanded] = useState(false);
    const rest = days.slice(limit);

    return (
        <>
            {/* Nothing in here folds on its own, so the two kinds of height
                animation never run one inside the other. */}
            <AnimatedHeight>
                <ul className="space-y-1">
                    {days.slice(0, brief ? 1 : limit).map((day) => (
                        <ShowDay key={day.date} day={day} brief={brief} />
                    ))}
                </ul>
            </AnimatedHeight>
            {rest.length > 0 && (
                <Collapse open={!brief}>
                    <Collapse open={expanded} innerClassName="pt-1">
                        <ul className="space-y-1">
                            {rest.map((day) => (
                                <ShowDay key={day.date} day={day} />
                            ))}
                        </ul>
                    </Collapse>
                    <div className="pt-1">
                        <MoreToggle open={expanded} onToggle={() => setExpanded((open) => !open)}>
                            {expanded
                                ? 'Fewer dates'
                                : `${rest.length} more ${rest.length === 1 ? 'date' : 'dates'}`}
                        </MoreToggle>
                    </div>
                </Collapse>
            )}
        </>
    );
};

/** One venue's dates for a film, under the venue's name. */
const Showtimes: React.FC<{ run: VenueRun; limit?: number }> = ({ run, limit = 1 }) => (
    <div>
        <p className="mb-0.5 flex flex-wrap items-baseline gap-x-2 text-sm">
            <a
                href={run.venue.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-200 transition-colors hover:text-blue-300"
            >
                {run.venue.name}
            </a>
            <span className="text-xs text-slate-400">{CITIES[run.venue.city]}</span>
            <VenueMapLink venue={run.venue} />
        </p>
        <ShowDays days={run.days} limit={limit} />
    </div>
);

export default Showtimes;
