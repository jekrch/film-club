import React from 'react';
import { motion } from 'framer-motion';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { useArrival, useStill } from '../slideClock';
import { beat, columnBuild, columnLabel, growColumn } from './format';

interface MemberScoresProps {
    scores: NonNullable<MemberRetrospective['scores']>;
    accent: string;
}

const tenths = (n: number): string => n.toFixed(1);

/**
 * How they scored the club's films this year: the average and the shape of
 * it. The columns rise along the scale, each figure
 * there as its column lands, and the score they gave most rises last, on its
 * own. Only club scores count here; their own log gets one line of its own.
 */
const MemberScores: React.FC<MemberScoresProps> = ({ scores, accent }) => {
    const still = useStill();
    const tallest = Math.max(1, ...scores.distribution.map((d) => d.count));
    const most = scores.distribution.findIndex((d) => d.count === tallest);
    const build = columnBuild(scores.distribution.length, most < 0 ? null : most, beat(1) + 0.4);
    useArrival(build.end);
    return (
        <Slide>
            <Reveal>
                <Eyebrow color={accent}>Your club scores</Eyebrow>
                <p className="mt-4 font-figures figures-trim lining-nums text-[5.5rem] leading-none text-slate-50 sm:text-[8rem]">
                    {tenths(scores.average)}
                </p>
                <p className="font-serif text-2xl text-slate-200 sm:text-3xl">
                    your average score across the {scores.count} club film
                    {scores.count === 1 ? '' : 's'} you rated
                </p>
            </Reveal>
            <Reveal step={1}>
                <p className="mt-8 text-sm text-slate-400">
                    How many club films you gave each score
                </p>
                <div className="mt-3 flex max-w-lg items-end gap-1.5 sm:gap-2">
                    {scores.distribution.map(({ score, count }, i) => (
                        <div
                            key={score}
                            className="flex flex-1 flex-col items-center gap-1"
                            aria-label={`Score ${score}: ${count} film${count === 1 ? '' : 's'}`}
                        >
                            {count > 0 && (
                                <motion.span
                                    className="font-serif text-xs text-slate-400"
                                    {...columnLabel(build.columns[i], still)}
                                >
                                    {count}
                                </motion.span>
                            )}
                            <motion.div
                                className="w-full rounded-t-sm"
                                style={{
                                    height: `${Math.max(2, (count / tallest) * 96)}px`,
                                    backgroundColor: count ? accent : 'rgba(242,245,248,0.12)',
                                    transformOrigin: '50% 100%',
                                }}
                                {...growColumn(build.columns[i], still)}
                            />
                            {/* The x axis is the popcorn scale: a bucket over each score, empty at 0. */}
                            <img
                                src="/popcorn.svg"
                                alt=""
                                aria-hidden="true"
                                className={`mt-1 h-4 w-4 sm:h-5 sm:w-5 ${
                                    score === 0 ? 'opacity-60 brightness-50' : ''
                                }`}
                            />
                            <span className="font-serif text-xs text-slate-500">{score}</span>
                        </div>
                    ))}
                </div>
            </Reveal>
            {scores.logAverage !== null && (
                <Reveal step={4}>
                    <p className="mt-6 text-slate-400">
                        Not counted above: the {scores.logCount} film
                        {scores.logCount === 1 ? '' : 's'} you scored in your own log averaged{' '}
                        {scores.logAverage.toFixed(1)}.
                    </p>
                </Reveal>
            )}
        </Slide>
    );
};

export default MemberScores;
