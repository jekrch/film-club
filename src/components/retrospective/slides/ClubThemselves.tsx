import React from 'react';
import { Link } from 'react-router-dom';
import type { ClubRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import { Poster } from './shared';
import { numberWord } from './format';

interface ClubThemselvesProps {
    themselves: NonNullable<ClubRetrospective['themselves']>;
    reel: string[];
    accent: string;
}

/** A film's names past this many are folded into "and N more", leaving room for the line. */
const NAMES_SHOWN = 4;

/** The names a film's column lists, with how many more there are. */
const shownNames = (names: string[]): { shown: string[]; more: number } =>
    names.length <= NAMES_SHOWN
        ? { shown: names, more: 0 }
        : { shown: names.slice(0, NAMES_SHOWN - 1), more: names.length - (NAMES_SHOWN - 1) };

/**
 * As themselves: how many of the year's credited cast played themselves, then
 * the films they did it on, each with its poster and who.
 */
const ClubThemselves: React.FC<ClubThemselvesProps> = ({ themselves, reel, accent }) => {
    const count = themselves.reduce((sum, t) => sum + t.names.length, 0);
    return (
        <Slide reel={reel}>
            <Reveal>
                <Eyebrow color={accent}>As themselves</Eyebrow>
                <div className="mt-4 flex items-baseline gap-3 sm:gap-5">
                    <p className="font-figures figures-trim lining-nums text-7xl leading-none text-slate-50 sm:text-8xl">
                        {count}
                    </p>
                    <p className="font-serif text-xl leading-snug text-slate-200 sm:text-3xl">
                        credited cast {count === 1 ? 'member' : 'members'}
                        <br />
                        played themselves
                    </p>
                </div>
            </Reveal>
            <div
                className="grid grid-cols-2 sm:grid-cols-4"
                style={{ marginTop: give('2rem', '1rem'), gap: give('1.75rem', '1rem') }}
            >
                {themselves.map(({ film, names }, i) => {
                    const { shown, more } = shownNames(names);
                    return (
                        <Reveal key={film.imdbID} step={1 + i * 0.8} className="min-w-0">
                            <Poster
                                src={film.poster}
                                title={film.title}
                                to={`/films/${film.imdbID}`}
                                className="w-12 sm:w-20"
                            />
                            <Link
                                to={`/films/${film.imdbID}`}
                                className="mt-2 block font-serif text-base leading-tight text-slate-100 transition-colors hover:text-slate-300 sm:text-lg"
                            >
                                {film.title}
                            </Link>
                            <ul className="mt-1.5 space-y-0.5 text-sm leading-snug text-slate-400">
                                {shown.map((name) => (
                                    <li key={name}>{name}</li>
                                ))}
                                {more > 0 && (
                                    <li className="text-slate-500">and {numberWord(more)} more</li>
                                )}
                            </ul>
                        </Reveal>
                    );
                })}
            </div>
        </Slide>
    );
};

export default ClubThemselves;
