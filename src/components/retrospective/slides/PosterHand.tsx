import React, { useState } from 'react';
import { motion } from 'framer-motion';
import type { Film } from '../../../types/film';
import { useArrival, useStill } from '../slideClock';
import { beat, DEAL_S, MOTION, SPRING, TURN_S } from './format';
import { Unwrapping } from './CandyWrapper';
import { Poster } from './shared';

/**
 * Where the hand is held: the point every poster in it turns about, as a
 * share of a poster's height from its top. Well below the posters, so a
 * turn moves each one aside as well as tilting it.
 */
const PIVOT = 2.6;

/** How far a pivot sits from a poster's centre, in poster widths (posters are 2:3). */
const REACH = (PIVOT - 0.5) * 1.5;

/** Degrees between neighbours: wide for two, closing up so a big hand stays within 12° a side. */
const fanStep = (count: number): number => (count === 2 ? 13 : Math.min(10, 24 / (count - 1)));

/** How much wider than its own posters a fan opened `open` times as far stands each side, in poster widths. */
const fanReach = (count: number, open: number): number => {
    if (count < 2) return 0;
    const outer = (((count - 1) / 2) * fanStep(count) * open * Math.PI) / 180;
    // The outermost poster's centre moves aside by the pivot's reach; its
    // top corner swings out half a poster's height further.
    return (REACH + 0.75) * Math.sin(outer);
};

/** What a hand needs of a film to draw it. */
type HandFilm = Pick<Film, 'imdbID' | 'title' | 'poster'>;

interface PosterHandProps {
    films: HandFilm[];
    /**
     * Sets `--card`, a poster's width, at each breakpoint: e.g.
     * `[--card:7rem] sm:[--card:9rem]`. The hand keeps room either side for
     * its fan from it.
     */
    sizeClass: string;
    /** The poster lifted out of the hand, for a caller that lifts them itself. */
    lifted?: number | null;
    onLift?: (index: number | null) => void;
    /** Fan it out further, as a hand is spread to show it. */
    open?: boolean;
    /** A poster to light in the accent. */
    lit?: (film: HandFilm) => boolean;
    accent?: string;
    /** The beat the first poster is dealt on. */
    step?: number;
    /** Steps between one poster being dealt and the next. */
    dealEvery?: number;
    /**
     * Deal the hand still in its candy wrappers and unwrap each card at its
     * own moment, in seconds from the slide's start (see `turnTimes`). Each
     * card in the hand comes in a different flavour of wrapper.
     */
    turns?: number[];
    /** A card to raise a little out of the hand once it's unwrapped: the best of them. */
    crown?: (film: HandFilm) => boolean;
    className?: string;
}

/**
 * Which jar a hand's wrappers start from, so not every hand opens on the same
 * flavour. The rest follow on in order, so neighbours never match.
 */
const firstJar = (seed = ''): number => {
    let jar = 0;
    for (let i = 0; i < seed.length; i++) jar = (jar * 31 + seed.charCodeAt(i)) % 997;
    return jar;
};

/** How much further an open hand fans. */
const OPENED = 1.35;

/**
 * When a spring counts as settled. Motion's own threshold for a move of five
 * or more (degrees, pixels, percent) is half a unit: it stops the spring that
 * far short and jumps the rest. Half a degree, turned about a pivot this far
 * below the poster, flicks its top a few pixels as it lands, which is the
 * stutter a hand used to settle with. Held to a hundredth instead, the last
 * step is far under a pixel.
 */
const REST = { restDelta: 0.01, restSpeed: 0.1 } as const;

/** The hand fanning out: unhurried, settling with only a breath of overshoot. */
const DEAL = { type: 'spring', visualDuration: DEAL_S, bounce: 0.08, ...REST } as const;

/** A poster lifting or easing aside: quick, and without any bounce to jitter. */
const LIFT = { ...SPRING, ...REST } as const;

const pivot = `50% ${PIVOT * 100}%`;

/** How far a crowned card stands out of the hand, along its own length. */
const CROWNED = '-11%';

/**
 * Posters held as a hand of cards: every one turns about one pivot well below
 * it, so they splay from a single point and never cross at their own centres,
 * and each lies on the one before it, left to right, as they were dealt. That
 * order never changes: a lifted poster slides up along its own length, out
 * from under the next, rather than jumping through it, and the others ease
 * apart to make room. Dealt from a squared-up pile when it arrives.
 *
 * Every part that moves is its own layer (`will-change-transform`), so a
 * poster, its shadow and its sheen are drawn once, sharp, and then turned and
 * slid as a picture. Repainted at each new angle instead, every frame, the
 * posters came out coarse and the deal stuttered. Nothing in a hand scales,
 * so a layer never has to be drawn again at a new size.
 */
const PosterHand: React.FC<PosterHandProps> = ({
    films,
    sizeClass,
    lifted: liftedProp,
    onLift,
    open = false,
    lit,
    accent,
    step = 1,
    dealEvery = 0.5,
    turns,
    crown,
    className = '',
}) => {
    const [liftedOwn, setLiftedOwn] = useState<number | null>(null);
    const lifted = liftedProp !== undefined ? liftedProp : liftedOwn;
    const lift = (i: number | null) => (onLift ? onLift(i) : setLiftedOwn(i));
    // Each poster is dealt at its own moment after the hand arrives. Re-aimed
    // before then, as it is when the hand is opened mid-deal, it waits only
    // for what is left of that, and after it moves at once. Waiting the whole
    // delay over again on every re-aim froze a hand half-fanned for seconds,
    // and for as long as the pointer kept crossing in and out of its seat.
    const [arrivedAt] = useState(() => performance.now());
    const dealIn = (i: number): number =>
        Math.max(0, beat(step + i * dealEvery) - (performance.now() - arrivedAt) / 1000);
    const still = useStill();
    // The hand is in once its last poster has been dealt and come to rest, or,
    // dealt wrapped, once the last card is unwrapped (and been raised).
    useArrival(
        turns?.length
            ? Math.max(...turns) + TURN_S + (crown ? MOTION.settle.duration : 0)
            : beat(step + Math.max(0, films.length - 1) * dealEvery) + DEAL.visualDuration
    );
    // Each unwrapping is timed from the hand's arrival, as its deal is.
    const faceDown = !!turns && !still;

    const count = films.length;
    const middle = (count - 1) / 2;
    const stepAngle = fanStep(count);
    const spreadBy = open ? OPENED : 1;

    return (
        <div
            className={`grid justify-items-center ${sizeClass} ${className}`}
            style={{
                // Room for the fan at its widest, and for a lifted poster.
                paddingInline: `calc(var(--card) * ${fanReach(count, OPENED).toFixed(3)})`,
                paddingTop: 'calc(var(--card) * 0.3)',
            }}
            role="list"
        >
            {films.map((film, i) => {
                const up = lifted === i;
                // The others ease apart a little to make room for it.
                const aside = lifted === null || up ? 0 : i < lifted ? -2 : 2;
                const lights = !!accent && !!lit?.(film);
                // A card still wrapped mustn't give away that it's the best.
                const ring = lights && !faceDown ? `0 0 0 2px ${accent}, ` : '';
                const turnAt = turns?.[i] ?? 0;
                const raised = !!crown?.(film);
                const face = (
                    <>
                        {/* Opaque while its poster loads, as card stock is. */}
                        <div className="relative rounded-sm bg-slate-800">
                            <Poster
                                src={film.poster}
                                title={film.title}
                                to={`/films/${film.imdbID}`}
                                steady
                                handoff={false}
                                className="w-(--card)"
                            />
                        </div>
                        {/* A sheen, as a light above catches a printed sheet. */}
                        <div
                            className="pointer-events-none absolute inset-0 rounded-sm bg-linear-to-br from-white/10 via-transparent to-black/25"
                            aria-hidden="true"
                        />
                    </>
                );
                return (
                    <motion.div
                        key={film.imdbID}
                        role="listitem"
                        className="relative will-change-transform [grid-area:1/1]"
                        style={{ zIndex: i + 1, transformOrigin: pivot }}
                        initial={still ? false : { opacity: 0, rotate: 0, y: 24 }}
                        animate={{ opacity: 1, rotate: (i - middle) * stepAngle * spreadBy, y: 0 }}
                        transition={still ? { duration: 0 } : { ...DEAL, delay: dealIn(i) }}
                        onHoverStart={() => lift(i)}
                        onHoverEnd={() => lift(null)}
                    >
                        {/* Where the poster rests, which is what the pointer
                        finds it by. It stays put while the poster lifts and
                        its neighbours ease aside, so neither can slide out
                        from under the pointer and hand it to the next poster,
                        which is what set a hand flickering. Positioned
                        before the poster, so the poster still takes clicks. */}
                        <div className="absolute inset-0" aria-hidden="true" />
                        <motion.div
                            className="relative will-change-transform"
                            style={{ transformOrigin: pivot }}
                            animate={{ rotate: aside }}
                            transition={still ? { duration: 0 } : LIFT}
                        >
                            {/* Inside the turn, so "up" is along the poster. */}
                            <motion.div
                                className="will-change-transform"
                                initial={still || !raised ? false : { y: '0%' }}
                                animate={{ y: raised ? CROWNED : '0%' }}
                                transition={
                                    still
                                        ? { duration: 0 }
                                        : { ...MOTION.settle, delay: turnAt + TURN_S }
                                }
                            >
                                <motion.div
                                    className="relative rounded-sm will-change-transform"
                                    style={{ boxShadow: `${ring}0 6px 12px -4px rgba(0,0,0,0.7)` }}
                                    animate={{ y: up ? '-16%' : '0%' }}
                                    transition={still ? { duration: 0 } : LIFT}
                                >
                                    {/* The deeper shadow of a poster held up off
                                    the rest, faded in rather than redrawn each
                                    frame. */}
                                    <motion.div
                                        className="pointer-events-none absolute inset-0 rounded-sm shadow-[0_26px_34px_-12px_rgba(0,0,0,0.85)]"
                                        initial={false}
                                        animate={{ opacity: up ? 1 : 0 }}
                                        transition={still ? { duration: 0 } : LIFT}
                                        aria-hidden="true"
                                    />
                                    {faceDown ? (
                                        <Unwrapping
                                            at={turnAt}
                                            flavour={firstJar(films[0]?.imdbID) + i}
                                            flip={i % 2 === 1}
                                        >
                                            {face}
                                        </Unwrapping>
                                    ) : (
                                        face
                                    )}
                                    {lights && faceDown && (
                                        <motion.div
                                            className="pointer-events-none absolute inset-0 rounded-sm"
                                            style={{ boxShadow: `0 0 0 2px ${accent}` }}
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{
                                                ...MOTION.whisper,
                                                delay: turnAt + TURN_S * 0.8,
                                            }}
                                            aria-hidden="true"
                                        />
                                    )}
                                </motion.div>
                            </motion.div>
                        </motion.div>
                    </motion.div>
                );
            })}
        </div>
    );
};

export default PosterHand;
