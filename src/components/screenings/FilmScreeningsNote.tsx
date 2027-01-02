import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Showtimes from './Showtimes';
import { useScreenings } from '../../api/screenings';
import { groupScreenings } from '../../utils/screeningUtils';

/** Theaters shown here; a new release can be at a dozen. */
const MAX_VENUES = 4;

/**
 * A film page's upcoming screenings. Every city, whatever the screenings page
 * is narrowed to: this is about the film. Nothing at all when there are none.
 */
const FilmScreeningsNote: React.FC<{ imdbID: string }> = ({ imdbID }) => {
    const { file } = useScreenings();
    const runs = useMemo(
        () => (file ? groupScreenings(file).find((film) => film.imdbID === imdbID)?.runs : null),
        [file, imdbID]
    );
    if (!runs) return null;

    return (
        <section aria-label="Upcoming screenings" className="mb-6 border-l border-blue-400/60 pl-4">
            <h2 className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-blue-300/80">
                Playing near the club
            </h2>
            <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {runs.slice(0, MAX_VENUES).map((run) => (
                    <Showtimes key={run.id} run={run} limit={2} />
                ))}
            </div>
            {runs.length > MAX_VENUES && (
                <Link
                    to="/screenings"
                    className="mt-3 inline-block text-xs font-medium text-blue-400 transition-colors hover:text-blue-300"
                >
                    All {runs.length} theaters
                </Link>
            )}
        </section>
    );
};

export default FilmScreeningsNote;
