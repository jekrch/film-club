import React from 'react';
import { motion, type Easing } from 'framer-motion';
import { Link } from 'react-router-dom';
import type { ClubRetrospective } from '../../../utils/retrospectiveUtils';
import CircularImage from '../../common/CircularImage';
import Slide, { Eyebrow, Masked } from '../Slide';
import { useArrival, useStill } from '../slideClock';
import { faceHandoff, leaveMotion, MONTHS, MOTION, riseInto } from './format';

interface ClubWelcomeProps {
    year: number;
    welcome: NonNullable<ClubRetrospective['welcomes']>[number];
    accent: string;
}

/**
 * The card's timeline, in seconds. Slower than the other slides' quick
 * reveal on purpose: the line is read in full, a beat of nothing, then the
 * face rolls in, and only once it has settled does the name follow.
 */
const AT = {
    eyebrow: 0.3,
    face: 2.0,
    name: 4.7,
    film: 5.2,
} as const;

/**
 * How far the face rolls in from, and how far it turns on the way: about what
 * a wheel its size would turn over that distance, so it reads as rolling
 * rather than spinning.
 */
const ROLL_FROM = -450;
const ROLL_TURN = -400;

/**
 * The roll itself: a slow coast that eases to a stop just past centre, then
 * one soft rock back and a smaller one forward before it rests. The overshoot
 * and its turn are kept in the same wheel ratio as the roll, so the rock
 * reads as the face teetering rather than sliding.
 */
const ROLL_S = 3.0;
const ROLL_TIMES = [0, 0.68, 0.86, 1];
const ROLL_EASE: Easing[] = [[0.25, 0.6, 0.3, 1], 'easeInOut', 'easeInOut'];
const ROLL_X = [ROLL_FROM, 12, -4, 0];
const ROLL_ROTATE = [ROLL_TURN, 10, -3.5, 0];
const ROLL = { duration: ROLL_S, times: ROLL_TIMES, ease: ROLL_EASE, delay: AT.face };

/**
 * The roll as whole transforms, the shift and the turn in step, so it runs on
 * the compositor: the face is drawn once and turned as a picture, smooth and
 * sharp, rather than redrawn at a new angle every frame. Each keyframe lists
 * the same functions, so the browser turns through every degree between them
 * rather than taking the shortest way round.
 */
const rollAt = (x: number, turn: number) => `translateX(${x}px) rotate(${turn}deg)`;
const ROLL_FRAMES = ROLL_X.map((x, i) => rollAt(x, ROLL_ROTATE[i]));

/** Fades up into place at `at` seconds, or simply is there for reduced motion. */
const Arrive: React.FC<{
    at: number;
    rise?: number;
    children: React.ReactNode;
}> = ({ at, rise = 10, children }) => {
    const still = useStill();
    useArrival(at + MOTION.settle.duration);
    return (
        <motion.div
            {...riseInto(rise, still)}
            {...leaveMotion(at > 1 ? 2 : 0)}
            transition={{ ...MOTION.settle, delay: at }}
        >
            {children}
        </motion.div>
    );
};

/**
 * A card for someone who arrived this year: the line that greets them, their
 * face rolling in from the side to settle under it, and the first club film
 * they scored, which the deck plays behind it.
 */
const ClubWelcome: React.FC<ClubWelcomeProps> = ({ year, welcome, accent }) => {
    const { member, line, first } = welcome;
    const date = first?.parsedWatchDate;
    const still = useStill();
    return (
        <Slide className="text-center">
            <Arrive at={AT.eyebrow} rise={0}>
                <Eyebrow color={accent}>New in {year}</Eyebrow>
            </Arrive>
            <h2 className="mt-4 font-serif text-4xl leading-tight text-balance text-slate-50 sm:text-6xl">
                <Masked>{line}</Masked>
            </h2>
            {/* Clipped across, so the slide doesn't scroll sideways while the
            face is still off to the left; the ring's edge stays clear above
            and below. */}
            <div className="mt-8 overflow-x-clip">
                <motion.div
                    className="mx-auto w-fit rounded-full p-1"
                    style={{ boxShadow: `0 0 0 2px ${accent}` }}
                    data-handoff={faceHandoff(member.name)}
                    initial={still ? false : { transform: ROLL_FRAMES[0], opacity: 0 }}
                    animate={
                        still
                            ? { opacity: 1 }
                            : {
                                  transform: ROLL_FRAMES,
                                  opacity: 1,
                                  transitionEnd: { transform: 'none' },
                              }
                    }
                    transition={{
                        transform: ROLL,
                        opacity: { ...MOTION.whisper, delay: AT.face },
                    }}
                >
                    <CircularImage
                        src={member.image}
                        alt={member.name}
                        size="w-28 h-28 sm:w-36 sm:h-36"
                    />
                </motion.div>
            </div>
            <Arrive at={AT.name}>
                <p className="mt-4 font-serif text-2xl text-slate-100 sm:text-3xl">{member.name}</p>
                {member.title && (
                    <p className="mt-1 text-sm text-slate-400 sm:text-base">{member.title}</p>
                )}
            </Arrive>
            {first && date && (
                <Arrive at={AT.film}>
                    <p className="mt-8 text-slate-400">
                        First screening:{' '}
                        <Link
                            to={`/films/${first.imdbID}`}
                            className="font-serif text-slate-200 transition-colors hover:text-slate-50"
                        >
                            {first.title}
                        </Link>
                        , {MONTHS[date.getUTCMonth()]} {date.getUTCDate()}
                    </p>
                </Arrive>
            )}
        </Slide>
    );
};

export default ClubWelcome;
