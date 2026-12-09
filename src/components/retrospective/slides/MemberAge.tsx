import React, { useEffect, useState } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import type { FilmAge, WorldFilm } from '../../../utils/retrospectiveUtils';
import { prefersReducedMotion } from '../../../utils/motion';
import { FILM_AGE } from '../../../config/retrospective';
import { give } from '../../../hooks/useSqueeze';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { useArrival, useReading, useStill } from '../slideClock';
import {
    ageBasis,
    ageShelfLabel,
    beat,
    formatScore,
    leaveMotion,
    TWIN_FADE,
    twinPortrait,
} from './format';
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
    // The landed number, unseen, holds the width the whole count, so what's
    // beside it stays put while the digits change; the count sits over it,
    // against the side nearest the words.
    return (
        <span
            className={`relative inline-block ${className ?? ''}`}
            style={style}
            aria-label={String(to)}
        >
            <span aria-hidden="true" className="invisible">
                {to}
            </span>
            <motion.span aria-hidden="true" className="absolute right-0 top-0 whitespace-nowrap">
                {shown}
            </motion.span>
        </span>
    );
};

/**
 * The twin's face, faded into the slide's bottom right corner and running off
 * it, as it is on the closing card; in at `step`, with the line that names
 * them. A dark plate under it, faded the same way, keeps the deck's stills
 * from showing through: a face over someone else's is a muddle. The roster
 * slide puts it behind the team's coach too.
 */
export const TwinFace: React.FC<{ src: string; step: number }> = ({ src, step }) => (
    <Reveal step={step} className="pointer-events-none absolute inset-0">
        <div
            className="absolute -bottom-[3%] -right-[16%] aspect-[2/3] h-[42%] sm:-bottom-[6%] sm:-right-[4%] sm:h-[min(68%,44rem)]"
            style={{ maskImage: TWIN_FADE, WebkitMaskImage: TWIN_FADE }}
        >
            <div className="absolute inset-0 bg-slate-950/85" />
            <img
                src={src}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-50"
                onError={(e) => {
                    const box = e.currentTarget.parentElement;
                    if (box) box.style.display = 'none';
                }}
            />
        </div>
    </Reveal>
);

/** A small pill of a button, as the roster slide has them. */
const PILL =
    'inline-flex items-center rounded-full px-3 py-1 text-xs font-medium text-slate-300 ring-1 ring-slate-100/15 transition-colors hover:bg-slate-100/5 hover:text-slate-50 sm:text-sm';

/**
 * What sets up the twin: "That makes you the same age as", or how far the
 * film age is from theirs when no star is exactly it ("That makes you a year
 * younger than"); "made" of a year gone by.
 */
const twinSetUp = (
    twinAge: number,
    age: number,
    through: number,
    thisYear = new Date().getFullYear()
): string => {
    const gap = Math.abs(age - twinAge);
    const how = gap
        ? `${gap === 1 ? 'a year' : `${gap} years`} ${age < twinAge ? 'younger' : 'older'} than`
        : 'the same age as';
    return `That ${through >= thisYear ? 'makes' : 'made'} you ${how}`;
};

/** "…" a dot at a time from `at`, like someone drawing it out. Still: just "…". */
const Ellipsis: React.FC<{ at: number }> = ({ at }) => {
    const still = useStill();
    if (still) return <>…</>;
    return (
        <>
            {[0, 1, 2].map((i) => (
                <motion.span
                    key={i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.15, delay: at + i * 0.28 }}
                >
                    .
                </motion.span>
            ))}
        </>
    );
};

/** Between one digit of the year dropping in and the next, in seconds. */
const DIGIT_EVERY_S = 0.08;
/** A drop with a little bounce on landing. */
const BOUNCE = { type: 'spring', stiffness: 300, damping: 12, mass: 0.9 } as const;

/**
 * The year, its digits dropping in one after another from `step` and
 * bouncing as they land, like numbers falling into a scoreboard. Still: just
 * the year. It leaves as the slide's lines do (see `leaveMotion`).
 */
const YearDrop: React.FC<{ year: number; step: number }> = ({ year, step }) => {
    const still = useStill();
    const digits = String(year).split('');
    const start = beat(step);
    useArrival(still ? 0 : start + (digits.length - 1) * DIGIT_EVERY_S + 1.1);
    if (still) return <>{year}</>;
    return (
        <motion.span className="inline-block" aria-label={String(year)} {...leaveMotion(step)}>
            {digits.map((digit, i) => (
                <motion.span
                    key={i}
                    aria-hidden="true"
                    className="inline-block"
                    initial={{ opacity: 0, y: '-0.55em', scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                        opacity: { duration: 0.25, delay: start + i * DIGIT_EVERY_S },
                        y: { ...BOUNCE, delay: start + i * DIGIT_EVERY_S },
                        scale: { ...BOUNCE, delay: start + i * DIGIT_EVERY_S },
                    }}
                >
                    {digit}
                </motion.span>
            ))}
        </motion.span>
    );
};

/** Between one poster of the three coming in and the next, in seconds. */
const SHELF_EVERY_S = 0.14;
/** Between one poster of them all coming in and the next, and the most it waits. */
const ALL_EVERY_S = 0.035;
const ALL_LONGEST_S = 0.6;
/** How long a poster takes to land, and its score after it starts. */
const LAND_S = 0.9;
const DISC_AFTER_S = 0.45;
/** Fast off the mark, with a long soft landing. */
const GLIDE = [0.22, 1, 0.36, 1] as const;

/**
 * A poster with its score in a disc on its corner, in their colour. From `at`
 * seconds it glides up out of a slight shrink as it fades in, a sheen of light
 * passes over it as it lands (the three only), and the disc springs up on its
 * corner. Only transform and opacity move, so it all runs on the compositor.
 * Null `at`: just there.
 */
const Scored: React.FC<{
    film: WorldFilm;
    score: number;
    accent: string;
    at: number | null;
    small?: boolean;
}> = ({ film, score, accent, at, small = false }) => {
    const moving = at !== null;
    return (
        <motion.div
            className="relative"
            initial={moving ? { opacity: 0, transform: 'translateY(22px) scale(0.92)' } : false}
            animate={{
                opacity: 1,
                transform: 'translateY(0px) scale(1)',
                transitionEnd: { transform: 'none' },
            }}
            transition={{
                opacity: { duration: 0.45, delay: at ?? 0, ease: [0.4, 0, 0.2, 1] },
                transform: { duration: LAND_S, delay: at ?? 0, ease: GLIDE },
            }}
        >
            <Poster
                src={film.poster}
                title={film.title}
                to={film.isClubFilm ? `/films/${film.imdbID}` : undefined}
                className={small ? 'w-12 sm:w-16' : 'w-16 sm:w-24'}
            />
            {moving && !small && (
                <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-sm">
                    <motion.span
                        className="absolute inset-y-0 -left-full w-full bg-gradient-to-r from-transparent via-white/25 to-transparent"
                        initial={{ transform: 'translateX(0%) skewX(-18deg)' }}
                        animate={{ transform: 'translateX(220%) skewX(-18deg)' }}
                        transition={{ duration: 0.9, delay: at + 0.3, ease: [0.4, 0, 0.2, 1] }}
                    />
                </span>
            )}
            <motion.span
                className={`pointer-events-none absolute flex items-center justify-center rounded-full font-sans font-bold text-slate-950 ring-2 ring-slate-950 ${
                    small
                        ? '-bottom-1 -right-1 h-5 w-5 text-[0.6rem] sm:h-6 sm:w-6 sm:text-[0.7rem]'
                        : '-bottom-1.5 -right-1.5 h-7 w-7 text-xs sm:h-9 sm:w-9 sm:text-sm'
                }`}
                style={{ backgroundColor: accent }}
                aria-label={`scored ${formatScore(score)}`}
                initial={moving ? { opacity: 0, scale: 0.4 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                    opacity: { duration: 0.2, delay: (at ?? 0) + DISC_AFTER_S },
                    scale: {
                        type: 'spring',
                        stiffness: 520,
                        damping: 24,
                        delay: (at ?? 0) + DISC_AFTER_S,
                    },
                }}
            >
                {formatScore(score)}
            </motion.span>
        </motion.div>
    );
};

/**
 * The slide: the year, the age counting up, where it came from, their three
 * highest scores, and last, after a breath, the twin, the punch line: "That
 * makes you the same age as…", then their name, big, then a breath later
 * their face faded into the corner. A button by the three opens every film
 * the age came from, highest first, in a drawer that scrolls; a deck playing
 * itself holds the slide while it's open.
 */
const MemberAge: React.FC<MemberAgeProps> = ({ age, accent }) => {
    const face = age.twin && twinPortrait(age.twin);
    const [all, setAll] = useState(false);
    /** Whether the reader has opened them all, after which the three come straight back. */
    const [opened, setOpened] = useState(false);
    const still = useStill();
    useReading(all);
    const more = age.liked.length > age.shelf.length;
    /** The age once the year has landed and been read. */
    const ageAt = 3;
    /** The three once the age has counted up. */
    const shelfAt = ageAt + 2.8;
    const twinAt = age.shelf.length ? shelfAt + 3.8 : ageAt + 4.4;
    /** The name a breath after the set-up, and the face a breath after that. */
    const nameAt = twinAt + 2;
    const faceAt = nameAt + 2;
    // The reader's own doing, so it plays on a settled slide too: only a
    // reader who wants less motion gets the cut.
    const calm = prefersReducedMotion();
    /**
     * When the three start in: on their beat the first time, straight away
     * coming back from them all, and not at all when still. Opened, the
     * reader's own doing, so it plays on a settled slide too.
     */
    const topFrom = opened ? (calm ? null : 0.05) : still ? null : beat(shelfAt) + 0.15;
    useArrival(
        topFrom === null
            ? 0
            : topFrom +
                  (age.shelf.length - 1) * SHELF_EVERY_S +
                  Math.max(LAND_S, DISC_AFTER_S + 0.4)
    );
    const swap = {
        // The first time in, the posters bring themselves.
        initial: calm || !opened ? false : { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0, transition: { duration: calm ? 0 : 0.15 } },
        transition: { duration: calm ? 0 : 0.3 },
    } as const;
    return (
        <Slide glideKey={all} backdrop={face ? <TwinFace src={face} step={faceAt} /> : undefined}>
            <Reveal>
                <Eyebrow color={accent}>Your film age</Eyebrow>
                <p className="mt-4 max-w-md font-serif text-2xl leading-snug text-slate-200 sm:text-3xl lg:max-w-2xl">
                    You watched like someone who came of age in
                </p>
            </Reveal>
            {/* Stacked where there's height to spare; side by side on a wide
                window, where height is what runs out. */}
            <div className="md:landscape:flex md:landscape:items-baseline md:landscape:gap-16">
                <p className="font-figures figures-trim lining-nums text-[5.5rem] leading-none text-slate-50 sm:text-[8rem]">
                    <YearDrop year={age.peakYear} step={1} />
                </p>
                <Reveal step={ageAt}>
                    <div
                        // Beside the year, it needs no room above it.
                        className="flex items-baseline gap-4 sm:gap-6 md:landscape:mt-0!"
                        style={{ marginTop: give('2rem', '1rem') }}
                    >
                        <RollUp
                            to={age.age}
                            at={beat(ageAt)}
                            className="font-figures figures-trim lining-nums text-[6.5rem] leading-none sm:text-[9rem]"
                            style={{ color: accent }}
                        />
                        <p className="font-serif text-2xl leading-tight text-slate-200 sm:text-3xl">
                            your film
                            <br />
                            age
                        </p>
                    </div>
                </Reveal>
            </div>
            <Reveal step={ageAt + 2}>
                <p className="mt-3 text-sm text-slate-400 sm:text-base">{ageBasis(age)}</p>
            </Reveal>
            {age.shelf.length > 0 && (
                <>
                    <Reveal step={shelfAt}>
                        <div
                            className="flex flex-wrap items-center gap-x-3 gap-y-2"
                            style={{ marginTop: give('2rem', '1rem') }}
                        >
                            <p className="text-sm text-slate-400 sm:text-base">
                                {ageShelfLabel(age.through)}
                            </p>
                            {more && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOpened(true);
                                        setAll((open) => !open);
                                    }}
                                    className={PILL}
                                    aria-expanded={all}
                                >
                                    {all ? 'Just the top three' : `See all ${age.liked.length}`}
                                </button>
                            )}
                        </div>
                    </Reveal>
                    {/* Not `initial={false}`: that would reach the posters inside
                        and stop their own entrance from playing. */}
                    <motion.div {...leaveMotion(shelfAt)}>
                        <AnimatePresence mode="wait">
                            {all ? (
                                <motion.div
                                    key="all"
                                    {...swap}
                                    // Swipes in it scroll it rather than turn the slide.
                                    data-deck-explore=""
                                    className="mt-3 overflow-y-auto overscroll-contain pb-2 pr-2"
                                    // Never so tall the slide can't fit it: a phone gets a row or two.
                                    style={{
                                        maxHeight: give('min(22rem, 36vh)', 'min(12rem, 16vh)'),
                                    }}
                                >
                                    <div className="flex flex-wrap gap-3 sm:gap-4">
                                        {age.liked.map(({ film, score }, i) => (
                                            <Scored
                                                key={film.imdbID}
                                                film={film}
                                                score={score}
                                                accent={accent}
                                                at={
                                                    calm
                                                        ? null
                                                        : Math.min(i * ALL_EVERY_S, ALL_LONGEST_S)
                                                }
                                                small
                                            />
                                        ))}
                                    </div>
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="top"
                                    {...swap}
                                    className="mt-3 flex gap-4 sm:gap-5"
                                >
                                    {age.shelf.map(({ film, score }, i) => (
                                        <Scored
                                            key={film.imdbID}
                                            film={film}
                                            score={score}
                                            accent={accent}
                                            at={
                                                topFrom === null
                                                    ? null
                                                    : topFrom + i * SHELF_EVERY_S
                                            }
                                        />
                                    ))}
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                </>
            )}
            {age.twin && (
                <div style={{ marginTop: give('3rem', '1.25rem') }}>
                    <Reveal step={twinAt}>
                        <p className="font-serif text-xl text-slate-300 sm:text-2xl">
                            {twinSetUp(age.twin.age, age.age, age.through)}
                            <Ellipsis at={beat(twinAt) + 0.35} />
                        </p>
                    </Reveal>
                    <p className="mt-1 font-serif text-3xl leading-tight text-slate-50 sm:mt-2 sm:text-5xl">
                        <Masked step={nameAt}>{age.twin.name}</Masked>
                    </p>
                    <Reveal step={nameAt + 0.8}>
                        <p className="mt-1 font-serif text-lg italic text-slate-400 sm:text-2xl">
                            {age.twin.film.title}
                        </p>
                    </Reveal>
                </div>
            )}
        </Slide>
    );
};

export default MemberAge;
