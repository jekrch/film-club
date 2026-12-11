import React from 'react';
import { Link } from 'react-router-dom';
import AccentCard from '../common/AccentCard';
import Button from '../common/Button';
import FilmFrameWash from '../common/FilmFrameWash';
import type { FrequentPersonDataHook } from '../../hooks/useFrequentPersons';
import type { PersonCredit } from '../../utils/filmUtils';

/** How many of an artist's films the card lists before "View all". */
const SHOWN_CREDITS = 5;

interface FrequentPersonCardProps {
    person: FrequentPersonDataHook;
    onOpenCredits: (personName: string, filmography: PersonCredit[]) => void;
}

/**
 * One of the club's most-credited artists: their name in serif over the films
 * they're credited on, with stills from those films washed into the card's
 * right edge.
 */
const FrequentPersonCard: React.FC<FrequentPersonCardProps> = ({ person, onOpenCredits }) => {
    const filmography = person.filmography || [];
    const openCredits = () => onOpenCredits(person.name, filmography);

    return (
        <AccentCard
            surface="card"
            className="p-4 sm:p-5"
            contentClassName="flex h-full flex-col"
            // The wash is drawn from the artist's own films.
            decoration={<FilmFrameWash films={filmography.map((credit) => credit.film)} />}
        >
            <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-slate-700/60 pb-2.5">
                <h4 className="min-w-0">
                    <button
                        type="button"
                        onClick={openCredits}
                        title={`View all credits for ${person.name}`}
                        className="block max-w-full truncate rounded-sm text-left font-serif text-lg text-slate-100 transition-colors hover:text-blue-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50"
                    >
                        {person.name}
                    </button>
                </h4>
                <span className="flex-shrink-0 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500">
                    <span className="mr-1 font-serif text-sm normal-case tracking-normal tabular-nums text-slate-300">
                        {person.count}
                    </span>
                    films
                </span>
            </div>
            <ul className="space-y-2 text-sm">
                {filmography.slice(0, SHOWN_CREDITS).map(({ film, roles }) => (
                    <li key={film.imdbID}>
                        <Link
                            to={`/films/${film.imdbID}`}
                            className="text-slate-200 transition-colors hover:text-blue-300"
                        >
                            {film.title}
                        </Link>
                        <span className="ml-1.5 font-serif text-xs tabular-nums text-slate-500">
                            {film.year}
                        </span>
                        <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">
                            {roles.join(' · ')}
                        </span>
                    </li>
                ))}
            </ul>
            {filmography.length > SHOWN_CREDITS && (
                <div className="mt-auto pt-3 text-center">
                    <Button onClick={openCredits} variant="link" size="xs">
                        View all {filmography.length} credits...
                    </Button>
                </div>
            )}
        </AccentCard>
    );
};

export default FrequentPersonCard;
