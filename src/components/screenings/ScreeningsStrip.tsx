import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import SectionHeader, { sectionActionClass } from '../common/SectionHeader';
import { useScreenings } from '../../api/screenings';
import { CITIES } from '../../types/screenings';
import {
    formatScreeningDate,
    formatScreeningTime,
    groupScreenings,
    rememberedCity,
    splitScreenings,
} from '../../utils/screeningUtils';

const MAX_FILMS = 3;

/**
 * The home page's note that a club selection is on a screen nearby: the next
 * showing of each, in the reader's city if they've picked one. Club films only,
 * and nothing at all when none is playing.
 */
const ScreeningsStrip: React.FC = () => {
    const { file } = useScreenings();
    const [city] = useState(rememberedCity);
    const films = useMemo(
        () =>
            file
                ? splitScreenings(groupScreenings(file, { city }), { watched: {}, lists: [] }).club
                : [],
        [file, city]
    );
    if (films.length === 0) return null;

    return (
        <section aria-label="Club films in theaters">
            <SectionHeader
                title="In Theaters"
                size="sm"
                className="!mb-3"
                aside={
                    <Link
                        to="/screenings"
                        className={`${sectionActionClass} text-blue-400 hover:text-blue-300`}
                    >
                        All screenings
                    </Link>
                }
            />
            <ul>
                {films.slice(0, MAX_FILMS).map(({ film, runs: [run] }) => {
                    const { start } = run.days[0].showings[0];
                    return (
                        <li
                            key={film.imdbID}
                            className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-slate-700/40 py-2 first:border-t-0"
                        >
                            <Link
                                to={`/films/${film.imdbID}`}
                                className="font-serif text-slate-200 transition-colors hover:text-blue-300"
                            >
                                {film.title}
                            </Link>
                            <span className="text-sm text-slate-400">
                                {formatScreeningDate(start)}, {formatScreeningTime(start)} ·{' '}
                                {run.venue.name}, {CITIES[run.venue.city]}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default ScreeningsStrip;
