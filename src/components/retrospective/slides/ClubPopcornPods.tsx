import React, { useEffect, useRef } from 'react';
import {
    animate,
    motion,
    useMotionValue,
    useTransform,
    type AnimationPlaybackControls,
} from 'framer-motion';
import { Link } from 'react-router-dom';
import type { Film } from '../../../types/film';
import type { ClubRetrospective } from '../../../utils/retrospectiveUtils';
import { parseRuntime } from '../../../utils/statUtils';
import { POPCORN_POD_POSTER_FILTER, PopcornPodStamp } from '../../films/PopcornPod';
import { give } from '../../../hooks/useSqueeze';
import Slide from '../Slide';
import { useStill } from '../slideClock';
import PopcornPops from './PopcornPops';
import { leaveMotion, MONTHS, MOTION, numberWord, riseInto } from './format';

interface ClubPopcornPodsProps {
    pods: NonNullable<ClubRetrospective['popcornPods']>;
}

/** "Once", "Twice", "Three times". */
const timesWord = (n: number): string => {
    if (n === 1) return 'Once';
    if (n === 2) return 'Twice';
    const word = numberWord(n);
    return `${word.charAt(0).toUpperCase()}${word.slice(1)} times`;
};

/** Every director, "A and B" for a pair. */
const directors = (film: Film): string | null => {
    const names = (film.director ?? '')
        .split(',')
        .map((n) => n.trim())
        .filter((n) => n && n !== 'N/A');
    if (!names.length) return null;
    return names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/** A pod's one-sheet, branded as it is on the films grid: drained of colour, sashed. */
const PodPoster: React.FC<{ film: Film }> = ({ film }) => (
    <Link
        to={`/films/${film.imdbID}`}
        className="group relative block w-28 overflow-hidden rounded-sm shadow-lg ring-1 ring-amber-400/30 sm:w-36"
    >
        {film.poster && !film.poster.includes('N/A') ? (
            <img
                src={film.poster}
                alt={film.title}
                className={`aspect-[2/3] w-full object-cover ${POPCORN_POD_POSTER_FILTER}`}
            />
        ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center bg-slate-800 p-2 text-center font-serif text-sm text-slate-300">
                {film.title}
            </div>
        )}
        <PopcornPodStamp />
    </Link>
);

/**
 * The slide's timeline, in seconds. Unlike most slides, which arrive nearly
 * whole, this one plays in order: the heading, with popcorn popping around
 * it, the films one by one, then, after a held breath, the line about their
 * length, and only then the clocks. Every clock winds together as far as the
 * shortest film runs, and lands there at once; then, after a beat, any that
 * run longer find their last few minutes on their own.
 */
const AT = {
    heading: 0.3,
    films: 1.5,
    /** Between one film and the next. */
    nextFilm: 0.5,
    long: 3.8,
    clocks: 4.7,
} as const;
const WIND_AT = AT.clocks + 0.5;
const WIND_S = 2.6;
const BEAT_S = 0.8;

/** Every pod at least this long, in minutes, and the slide says so before the clocks. */
const LONG_BOY = 150;

/**
 * How long the slide holds when the deck plays itself: long enough to see the
 * last clock land, which is later than most slides finish.
 */
export const POPCORN_PODS_HOLD_MS = 12000;

/** Fades up into place at `at` seconds, or simply is there for reduced motion. */
const Arrive: React.FC<{
    at: number;
    className?: string;
    style?: React.CSSProperties;
    children: React.ReactNode;
}> = ({ at, className, style, children }) => {
    const still = useStill();
    return (
        <motion.div
            className={className}
            style={style}
            {...riseInto(10, still)}
            {...leaveMotion(at > 1 ? 2 : 0)}
            transition={{ ...MOTION.settle, delay: at }}
        >
            {children}
        </motion.div>
    );
};

/**
 * A difference of only a few minutes is ticked off with a small spring, the
 * hand nudging past and settling. More than that, and the clock simply winds
 * on, since there's nothing close to make anything of.
 */
const TICKED = 5;

/** The grid's column for each film, so the posters and the clocks under them line up. */
const COLUMN = 'w-28 sm:w-44';

/**
 * A clock face whose hands wind from noon through the film's running time,
 * the minute hand once round for every hour, with the minutes counting up
 * beneath it in step. It winds with the others as far as `shared`, the
 * shortest of them, and only then on to its own.
 */
const RuntimeClock: React.FC<{ minutes: number; shared: number }> = ({ minutes, shared }) => {
    const still = useStill();
    const elapsed = useMotionValue(still ? minutes : 0);
    const minuteHand = useTransform(elapsed, (m) => (m / 60) * 360);
    const hourHand = useTransform(elapsed, (m) => (m / 720) * 360);
    const shown = useTransform(elapsed, (m) => Math.min(minutes, Math.max(0, Math.round(m))));
    const pop = useMotionValue(1);
    const glow = useMotionValue('rgb(248, 250, 252)');

    useEffect(() => {
        if (still) return;
        const running: AnimationPlaybackControls[] = [];
        let stopped = false;
        const together = animate(elapsed, shared, {
            duration: WIND_S,
            delay: WIND_AT,
            ease: [0.45, 0, 0.2, 1],
        });
        running.push(together);
        together.then(() => {
            const extra = minutes - shared;
            if (stopped || extra <= 0) return;
            running.push(
                animate(
                    elapsed,
                    minutes,
                    extra <= TICKED
                        ? { type: 'spring', stiffness: 320, damping: 14, delay: BEAT_S }
                        : { duration: 1.4, ease: 'easeOut', delay: BEAT_S }
                ),
                animate(pop, [1, 1.25, 1], { duration: 0.7, delay: BEAT_S, ease: 'easeOut' }),
                animate(glow, ['rgb(248, 250, 252)', 'rgb(252, 211, 77)', 'rgb(248, 250, 252)'], {
                    duration: 1.6,
                    delay: BEAT_S,
                    times: [0, 0.2, 1],
                })
            );
        });
        return () => {
            stopped = true;
            running.forEach((r) => r.stop());
        };
    }, [still, elapsed, pop, glow, minutes, shared]);

    return (
        <div className="flex flex-col items-center">
            <div className="relative h-16 w-16 sm:h-20 sm:w-20">
                <svg viewBox="0 0 100 100" className="absolute inset-0" aria-hidden="true">
                    <circle
                        cx="50"
                        cy="50"
                        r="46"
                        fill="rgba(15,23,42,0.6)"
                        stroke="rgba(251,191,36,0.45)"
                        strokeWidth="3"
                    />
                    {Array.from({ length: 12 }, (_, h) => (
                        <line
                            key={h}
                            x1="50"
                            y1={h % 3 ? 10 : 8}
                            x2="50"
                            y2="16"
                            stroke="rgba(226,232,240,0.55)"
                            strokeWidth={h % 3 ? 2 : 3}
                            transform={`rotate(${h * 30} 50 50)`}
                        />
                    ))}
                </svg>
                {/* The hands, each pivoting on its foot at the face's centre. */}
                <motion.div
                    className="absolute bottom-1/2 left-1/2 -ml-[2px] h-[26%] w-[4px] origin-bottom rounded-full bg-slate-100"
                    style={{ rotate: hourHand }}
                />
                <motion.div
                    className="absolute bottom-1/2 left-1/2 -ml-[1px] h-[38%] w-[2px] origin-bottom rounded-full bg-amber-300"
                    style={{ rotate: minuteHand }}
                />
                <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
            </div>
            <p className="mt-2 font-serif text-xl text-slate-50 sm:text-2xl">
                <motion.span
                    className="inline-block tabular-nums"
                    style={{ scale: pop, color: glow }}
                >
                    {shown}
                </motion.span>
                <span className="ml-[0.3em]">minutes</span>
            </p>
        </div>
    );
};

/**
 * The films we all happened to catch in theaters rather than picked, in the
 * pod's own cheapened livery, each over a clock that winds through its
 * running time. The clocks sit level in a row of their own, whatever the
 * captions above them run to, and when every film is long the slide says so
 * just before them. In the year the pod began, the slide says so.
 * No scores: a pod's out of 9 and nobody's pick, so there's nothing to set
 * against the year's selections. A pod still to come is shown as one.
 */
const ClubPopcornPods: React.FC<ClubPopcornPodsProps> = ({ pods }) => {
    const { watched, upcoming, firstYear } = pods;
    const films = [...watched, ...upcoming];
    const headline = useRef<HTMLHeadingElement>(null);
    const runtimes = films.map((film) => parseRuntime(film.runtime));
    const known = runtimes.filter((m): m is number => m !== null);
    const shared = known.length ? Math.min(...known) : 0;
    const long = known.length === films.length && shared >= LONG_BOY;
    return (
        <Slide className="text-center">
            <div className="relative">
                <PopcornPops headline={headline} />
                <Arrive at={AT.heading} className="relative">
                    <h2
                        ref={headline}
                        className="font-serif text-3xl leading-tight text-balance text-slate-50 sm:text-5xl"
                    >
                        {firstYear
                            ? 'The year of the Popcorn Pod'
                            : `${timesWord(films.length)} to the multiplex`}
                    </h2>
                    <p className="mx-auto mt-3 max-w-xl text-balance text-slate-300 sm:text-lg">
                        {timesWord(films.length)} this year we left the Channel for a theater.
                    </p>
                </Arrive>
            </div>
            <div
                className="mx-auto grid w-fit justify-center gap-x-6 sm:gap-x-10"
                style={{
                    gridTemplateColumns: `repeat(${films.length}, auto)`,
                    marginTop: give('2rem', '0.75rem'),
                    rowGap: give('1.5rem', '0.5rem'),
                }}
            >
                {films.map((film, i) => {
                    const date = i < watched.length ? watched[i].parsedWatchDate : null;
                    const by = directors(film);
                    return (
                        <Arrive key={film.imdbID} at={AT.films + i * AT.nextFilm}>
                            <div className={`flex flex-col items-center ${COLUMN}`}>
                                <PodPoster film={film} />
                                <p className="mt-3 font-serif text-lg leading-tight text-slate-50 sm:text-xl">
                                    {film.title}
                                </p>
                                {by && <p className="text-xs text-slate-400 sm:text-sm">{by}</p>}
                                <p className="mt-1 text-xs text-amber-300/90 sm:text-sm">
                                    {date
                                        ? `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`
                                        : 'Pod still to come'}
                                </p>
                            </div>
                        </Arrive>
                    );
                })}
                {long && (
                    <Arrive at={AT.long} style={{ gridColumn: '1 / -1' }}>
                        <p className="font-serif text-2xl italic text-amber-200 sm:text-3xl">
                            And they were long boys!
                        </p>
                    </Arrive>
                )}
                {films.map((film, i) => {
                    const minutes = runtimes[i];
                    return (
                        <Arrive key={`clock-${film.imdbID}`} at={AT.clocks}>
                            <div className={`flex justify-center ${COLUMN}`}>
                                {minutes !== null && (
                                    <RuntimeClock minutes={minutes} shared={shared} />
                                )}
                            </div>
                        </Arrive>
                    );
                })}
            </div>
        </Slide>
    );
};

export default ClubPopcornPods;
