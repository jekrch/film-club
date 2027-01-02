import React from 'react';
import { Link } from 'react-router-dom';
import ScreeningPoster from './ScreeningPoster';
import { ShowDays, VenueMapLink } from './Showtimes';
import VenueWash from './VenueWash';
import { CITIES } from '../../types/screenings';
import type { Film } from '../../types/film';
import { countValidRatings } from '../../utils/filmUtils';
import { calculateClubAverage } from '../../utils/ratingUtils';
import type { VenueProgram } from '../../utils/screeningUtils';

const DAYS_SHOWN = 3;

const ClubCredit: React.FC<{ film: Film }> = ({ film }) => {
    const selector = film.movieClubInfo?.selector;
    const ratings = film.movieClubInfo?.clubRatings;
    // One score isn't a club average, the same bar the film page sets.
    const average = countValidRatings(ratings) >= 2 ? calculateClubAverage(ratings) : null;
    return (
        <>
            {selector && (
                <>
                    Picked by{' '}
                    <Link
                        to={`/profile/${encodeURIComponent(selector)}`}
                        className="text-slate-300 transition-colors hover:text-blue-300"
                    >
                        {selector}
                    </Link>
                </>
            )}
            {selector && average !== null && ' · '}
            {average !== null && (
                <span className="whitespace-nowrap">Club average {average} / 9</span>
            )}
        </>
    );
};

/** A theater and the club's selections playing there, over its photo. */
const VenuePanel: React.FC<{ program: VenueProgram }> = ({ program: { venue, films } }) => (
    <div className="relative overflow-hidden rounded-lg border border-slate-700/50 bg-slate-800/40">
        <VenueWash photo={venue.photo} />
        <div className={`relative p-4 sm:p-6 ${venue.photo ? 'pt-28 sm:pt-6' : ''}`}>
            <h3 className="font-serif text-2xl leading-tight text-slate-100">
                <a
                    href={venue.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-100 transition-colors hover:text-blue-300"
                >
                    {venue.name}
                </a>
            </h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-300">
                {CITIES[venue.city]}
                <VenueMapLink venue={venue} />
            </p>
            <ul className="mt-5 grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                {films.map(({ film, days }) => (
                    <li key={film.imdbID} className="flex gap-4">
                        {/* The title beside it is the same link, so this one
                            stays out of the tab order. */}
                        <Link
                            to={`/films/${film.imdbID}`}
                            tabIndex={-1}
                            aria-hidden="true"
                            className="flex-shrink-0"
                        >
                            <ScreeningPoster src={film.poster} className="h-[120px] w-20" />
                        </Link>
                        <div className="min-w-0 flex-1">
                            <h4 className="font-serif text-lg leading-snug text-slate-100">
                                <Link
                                    to={`/films/${film.imdbID}`}
                                    className="text-slate-100 transition-colors hover:text-blue-300"
                                >
                                    {film.title}
                                </Link>
                            </h4>
                            <p className="mb-2 mt-0.5 text-xs leading-relaxed text-slate-400">
                                <ClubCredit film={film} />
                            </p>
                            <ShowDays days={days} limit={DAYS_SHOWN} />
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    </div>
);

export default VenuePanel;
