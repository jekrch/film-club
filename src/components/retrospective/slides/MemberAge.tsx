import React, { useEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import type { FilmAge } from '../../../utils/retrospectiveUtils';
import { FILM_AGE } from '../../../config/retrospective';
import { give } from '../../../hooks/useSqueeze';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { useArrival, useStill } from '../slideClock';
import { ageBasis, ageShelfLabel, beat, formatScore } from './format';
import { Poster } from './shared';

interface MemberAgeProps {
    age: FilmAge;
    accent: string;
}

/** How long the age takes to count up. */
const ROLL_S = 1.6;

/**
 * A number counting up to `to` from the youngest a film age can be, the way a
 * projector's frame counter runs, landing at `at`. Still: just the number.
 */
export const RollUp: React.FC<{
    to: number;
    at: number;
    className?: string;
    style?: React.CSSProperties;
}> = ({ to, at, className, style }) => {
    const still = useStill();
    const value = useMotionValue(still ? to : FILM_AGE.min);
    const shown = useTransform(value, (v) => String(Math.round(v)));
    useArrival(still ? 0 : at + ROLL_S);
    useEffect(() => {
        if (still) {
            value.set(to);
            return;
        }
        const roll = animate(value, to, { duration: ROLL_S, delay: at, ease: [0.16, 1, 0.3, 1] });
        return () => roll.stop();
    }, [still, to, at, value]);
    return (
        <motion.span className={className} style={style} aria-label={String(to)}>
            {shown}
        </motion.span>
    );
};

/**
 * Their film age: the year they watched like someone who came of age in,
 * then the age that makes them, counting up in their colour, with where it
 * came from in small print and their three highest scored of the films it
 * came from, each with its score (see `filmAge`).
 */
const MemberAge: React.FC<MemberAgeProps> = ({ age, accent }) => (
    <Slide>
        <Reveal>
            <Eyebrow color={accent}>Your film age</Eyebrow>
            <p className="mt-4 max-w-md font-serif text-2xl leading-snug text-slate-200 sm:text-3xl">
                You watched like someone who came of age in
            </p>
        </Reveal>
        <p className="font-figures figures-trim lining-nums text-[5.5rem] leading-none text-slate-50 sm:text-[8rem]">
            <Masked step={1}>{String(age.peakYear)}</Masked>
        </p>
        <Reveal step={2}>
            <div
                className="flex items-baseline gap-4 sm:gap-6"
                style={{ marginTop: give('2rem', '1rem') }}
            >
                <RollUp
                    to={age.age}
                    at={beat(2)}
                    className="font-figures figures-trim lining-nums text-[6.5rem] leading-none sm:text-[9rem]"
                    style={{ color: accent }}
                />
                <p className="font-serif text-2xl leading-tight text-slate-200 sm:text-3xl">
                    your film
                    <br />
                    age
                </p>
            </div>
            <p className="mt-3 text-sm text-slate-400 sm:text-base">{ageBasis(age)}</p>
        </Reveal>
        {age.shelf.length > 0 && (
            <Reveal step={3.4}>
                <p
                    className="text-sm text-slate-400 sm:text-base"
                    style={{ marginTop: give('2rem', '1rem') }}
                >
                    {ageShelfLabel(age.through)}
                </p>
                <div className="mt-3 flex gap-4 sm:gap-5">
                    {age.shelf.map(({ film, score }) => (
                        <div key={film.imdbID} className="relative">
                            <Poster
                                src={film.poster}
                                title={film.title}
                                to={film.isClubFilm ? `/films/${film.imdbID}` : undefined}
                                className="w-16 sm:w-24"
                            />
                            <span
                                className="pointer-events-none absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full font-sans text-xs font-bold text-slate-950 ring-2 ring-slate-950 sm:h-9 sm:w-9 sm:text-sm"
                                style={{ backgroundColor: accent }}
                                aria-label={`scored ${formatScore(score)}`}
                            >
                                {formatScore(score)}
                            </span>
                        </div>
                    ))}
                </div>
            </Reveal>
        )}
    </Slide>
);

export default MemberAge;
