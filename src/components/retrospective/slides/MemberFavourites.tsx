import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import { isImageSource } from '../../../utils/imageUrl';
import { formatScore, leaveMotion, placeLine } from './format';
import { Poster } from './shared';
import { HouseDark, Spotlit } from './Spotlight';

interface MemberFavouritesProps {
    scores: NonNullable<MemberRetrospective['scores']>;
    accent: string;
}

/**
 * The club film they scored highest this year: its poster found by a follow
 * spot in the dark, then the house up and the film set like a title over its
 * own frames, which the deck plays full screen behind it, with where it sits
 * among every score they've given when that's near the top; and, in a line
 * under it, the one they scored lowest.
 */
const MemberFavourites: React.FC<MemberFavouritesProps> = ({ scores, accent }) => {
    const { highest, highestPlace, lowest } = scores;
    return (
        <Slide align="bottom" backdrop={<HouseDark />}>
            {/* The spot brings the poster in; the wrapper only sees it out. */}
            {isImageSource(highest.film.poster) && (
                <motion.div
                    className="w-fit"
                    style={{ marginBottom: give('1.5rem', '0.75rem') }}
                    {...leaveMotion(2)}
                >
                    <Spotlit>
                        <div style={{ width: give('10rem', '5rem') }}>
                            <Poster
                                src={highest.film.poster}
                                title={highest.film.title}
                                to={`/films/${highest.film.imdbID}`}
                                className="w-full"
                            />
                        </div>
                    </Spotlit>
                </motion.div>
            )}
            <Reveal step={1}>
                <Eyebrow color={accent}>Your favourite</Eyebrow>
            </Reveal>
            <h2 className="mt-2 font-serif text-5xl leading-[0.95] text-balance text-slate-50 sm:text-7xl">
                <Masked step={1} wordClassName="group-hover/title:underline">
                    <Link
                        to={`/films/${highest.film.imdbID}`}
                        className="group/title text-inherit hover:underline"
                    >
                        {highest.film.title}
                    </Link>
                </Masked>
            </h2>
            <Reveal step={1.6}>
                <p className="mt-3 text-lg text-slate-300 sm:text-xl">
                    {highest.film.year.slice(0, 4)} · you gave it{' '}
                    <span style={{ color: accent }}>{formatScore(highest.score)}</span>
                </p>
            </Reveal>
            {highestPlace && (
                <Reveal step={3}>
                    <p className="mt-2 text-base text-slate-400 sm:text-lg">
                        {placeLine(highestPlace)}
                    </p>
                </Reveal>
            )}
            {lowest && (
                <Reveal step={4}>
                    <p className="mt-8 border-t border-slate-100/15 pt-4 text-slate-400">
                        Your lowest:{' '}
                        <Link
                            to={`/films/${lowest.film.imdbID}`}
                            className="font-serif text-slate-200 hover:underline"
                        >
                            {lowest.film.title}
                        </Link>
                        , at {formatScore(lowest.score)}
                    </p>
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberFavourites;
