import React from 'react';
import { Link } from 'react-router-dom';
import type { FilmCharacter } from '../../../utils/retrospectiveUtils';
import { give } from '../../../hooks/useSqueeze';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';

interface MemberCharacterProps {
    character: FilmCharacter;
    year: number;
    accent: string;
}

/**
 * Their character for the year: the lead of their favourite film (or the
 * film named for them), set like a title over the still that is them, which
 * the deck plays full screen behind it; the film and who played them under
 * the name, then a line of theirs from the film where one was picked
 * (`FILM_LEADS`), its opening quote mark hung in their colour.
 */
const MemberCharacter: React.FC<MemberCharacterProps> = ({ character, year, accent }) => {
    const { film, name, actor, quote } = character;
    const title = film.isClubFilm ? (
        <Link
            to={`/films/${film.imdbID}`}
            className="italic text-slate-100 transition-colors hover:text-slate-300"
        >
            {film.title}
        </Link>
    ) : (
        <span className="italic text-slate-100">{film.title}</span>
    );
    return (
        <Slide align="bottom">
            <Reveal>
                <Eyebrow color={accent}>Your character of {year}</Eyebrow>
            </Reveal>
            <h2 className="mt-2 font-serif text-6xl leading-[0.95] text-balance text-slate-50 sm:text-8xl">
                <Masked>{name}</Masked>
            </h2>
            <Reveal step={1}>
                <p className="mt-3 text-lg text-slate-300 sm:text-xl">
                    in {title}
                    {film.year ? ` (${film.year.slice(0, 4)})` : ''}
                    {actor && (
                        <>
                            <br className="sm:hidden" />
                            <span className="hidden sm:inline"> · </span>
                            played by {actor}
                        </>
                    )}
                </p>
            </Reveal>
            {quote && (
                <Reveal step={2.2}>
                    <blockquote
                        className="relative max-w-xl font-serif text-2xl italic leading-snug text-balance text-slate-50 sm:text-4xl"
                        style={{ marginTop: give('2rem', '1rem') }}
                    >
                        <span
                            className="absolute -left-[0.5em] not-italic"
                            style={{ color: accent }}
                            aria-hidden="true"
                        >
                            “
                        </span>
                        {quote}
                        <span aria-hidden="true">”</span>
                    </blockquote>
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberCharacter;
