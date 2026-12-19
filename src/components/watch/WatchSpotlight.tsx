import { useEffect, useRef, useState, type JSX } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { CueParts, FaceStack, memberTint, partLabel } from './primitives';
import type { FeedItem } from '../../watch/cues';
import type { CustomReaction } from '../../types/watchAlong';

interface WatchSpotlightProps {
    /** Only what has happened by now, oldest first: the same list the feed draws. */
    items: FeedItem[];
    library: CustomReaction[];
    me: string | null;
    /** Off in the settings, or the club's reactions are hidden. */
    enabled: boolean;
    /** Only reactions met while the clock runs are spotlit. */
    playing: boolean;
    /** The clock, so a track that loads late doesn't stage what has long passed. */
    now: number;
    /** A sheet is open: the member is already looking at the phone. */
    suppressed: boolean;
}

/** More arrivals than this at once is a jump in time, not the film playing. Matches the feed. */
const FANFARE_LIMIT = 5;

/** A reaction this many seconds old is history, not news. */
const FRESH_SECONDS = 8;

/** How long a reaction holds the stage, longer for a remark that needs reading. */
const holdFor = (item: FeedItem): number =>
    4000 + Math.min(5000, (item.cue.text?.length ?? 0) * 55);

/** The glyphs shrink as a reaction gets more of them, and when a remark shares the stage. */
const glyphSize = (parts: number, withText: boolean): string => {
    if (withText) return parts === 1 ? 'h-20 w-20' : 'h-14 w-14';
    if (parts === 1) return 'h-32 w-32';
    if (parts === 2) return 'h-24 w-24';
    if (parts <= 4) return 'h-16 w-16';
    return 'h-12 w-12';
};

const names = (members: string[], me: string | null): string =>
    members.map((member) => (member === me ? 'You' : member)).join(', ');

/**
 * The club's reactions, staged for a phone set down to one side of the screen.
 *
 * The feed reads well in the hand, but from the sofa its lines are too small
 * to notice. So when another member's reaction arrives as the film plays, it
 * takes the middle of the screen for a few seconds: their face, the reaction
 * at a size that reads from across the arm of a chair, and a remark in large
 * serif. A light in their colour swells around the screen's edge. The corner
 * of the eye catches a change in light long before it would catch a line of
 * text, and the colour says who before the face can be made out.
 *
 * Then it drops away into the feed, where the line is already waiting. A
 * newer arrival takes over at once; a touch anywhere sends it off early.
 * The viewer's own reactions are never staged: they made them.
 */
const WatchSpotlight = ({
    items,
    library,
    me,
    enabled,
    playing,
    now,
    suppressed,
}: WatchSpotlightProps): JSX.Element => {
    const reduceMotion = useReducedMotion();
    const [current, setCurrent] = useState<FeedItem | null>(null);
    const seen = useRef<Set<string>>(new Set(items.map((item) => item.key)));

    useEffect(() => {
        const arrived = items.filter((item) => !seen.current.has(item.key));
        arrived.forEach((item) => seen.current.add(item.key));

        // A seek backwards takes lines away; they can be spotlit again when replayed.
        const present = new Set(items.map((item) => item.key));
        seen.current.forEach((key) => {
            if (!present.has(key)) seen.current.delete(key);
        });
        setCurrent((shown) => (shown && !present.has(shown.key) ? null : shown));

        if (!enabled || !playing || suppressed) return;
        if (arrived.length === 0 || arrived.length > FANFARE_LIMIT) return;
        const pick = [...arrived].reverse().find((item) => !item.own);
        if (pick && now - pick.at < FRESH_SECONDS) setCurrent(pick);
        // Runs when the list changes; `now` is read, not watched.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, enabled, playing, suppressed]);

    useEffect(() => {
        if (!current) return;
        const timer = window.setTimeout(() => setCurrent(null), holdFor(current));
        return () => window.clearTimeout(timer);
    }, [current]);

    useEffect(() => {
        if (suppressed || !enabled) setCurrent(null);
    }, [suppressed, enabled]);

    useEffect(() => {
        if (!current) return;
        const dismiss = () => setCurrent(null);
        window.addEventListener('pointerdown', dismiss);
        return () => window.removeEventListener('pointerdown', dismiss);
    }, [current]);

    const tint = current ? memberTint(current.members[0]) : '255, 255, 255';
    const parts = current?.cue.parts ?? [];
    const text = current?.cue.text ?? null;
    const count = current?.cue.count ?? 1;

    return (
        <AnimatePresence>
            {current && (
                <motion.div
                    key={current.key}
                    className="pointer-events-none absolute inset-0 z-30"
                    aria-hidden="true"
                    initial={{ opacity: 1 }}
                    exit={{ opacity: 1, transition: { duration: 0.7 } }}
                >
                    {/* The room darkens, so the feed beneath (and its own
                        arrival) falls away, with a little of the member's
                        colour at the heart of the stage. */}
                    <motion.div
                        className="absolute inset-0"
                        style={{
                            background: `radial-gradient(ellipse 80% 45% at 50% 52%, rgba(${tint}, 0.14) 0%, transparent 70%), rgba(0, 0, 0, 0.86)`,
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, transition: { duration: 0.6 } }}
                        transition={{ duration: 0.4 }}
                    />

                    {/* The light around the edge: a swell, then a glow that
                        holds while the reaction does, for a late glance. */}
                    <motion.div
                        className="absolute inset-0"
                        style={{
                            boxShadow: `inset 0 0 110px 18px rgba(${tint}, 0.5), inset 0 0 24px 3px rgba(${tint}, 0.75)`,
                        }}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: [0, 1, 0.55] }}
                        exit={{ opacity: 0, transition: { duration: 0.7, ease: 'easeIn' } }}
                        transition={{ duration: 1.8, times: [0, 0.18, 1], ease: 'easeOut' }}
                    />
                    <div className="absolute inset-0 flex items-center justify-center px-8">
                        <motion.div
                            className="flex max-w-md flex-col items-center text-center"
                            initial={
                                reduceMotion
                                    ? { opacity: 0 }
                                    : { opacity: 0, scale: 0.72, y: 24, filter: 'blur(10px)' }
                            }
                            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                            exit={
                                reduceMotion
                                    ? { opacity: 0, transition: { duration: 0.4 } }
                                    : {
                                          opacity: 0,
                                          scale: 0.5,
                                          y: 160,
                                          filter: 'blur(6px)',
                                          transition: {
                                              duration: 0.55,
                                              ease: [0.55, 0, 0.75, 0.3],
                                          },
                                      }
                            }
                            transition={{
                                type: 'spring',
                                stiffness: 260,
                                damping: 24,
                                opacity: { duration: 0.3 },
                                filter: { duration: 0.35 },
                            }}
                        >
                            <span
                                className="rounded-full"
                                style={{ boxShadow: `0 0 36px 4px rgba(${tint}, 0.45)` }}
                            >
                                <FaceStack
                                    members={current.members}
                                    size="h-16 w-16"
                                    overlap="-ml-4"
                                />
                            </span>
                            <span
                                className="mt-3 text-[19px] font-medium leading-tight"
                                style={{ color: `rgb(${tint})` }}
                            >
                                {names(current.members, me)}
                            </span>

                            {parts.length > 0 && (
                                <motion.span
                                    className="mt-5 flex flex-wrap items-center justify-center gap-2"
                                    initial={reduceMotion ? false : { scale: 0.3, rotate: -12 }}
                                    animate={{ scale: 1, rotate: 0 }}
                                    transition={{
                                        type: 'spring',
                                        stiffness: 420,
                                        damping: 12,
                                        mass: 0.9,
                                        delay: 0.1,
                                    }}
                                >
                                    <CueParts
                                        parts={parts}
                                        labelFor={(part) => partLabel(part, library)}
                                        size={`${glyphSize(parts.length, text !== null)} drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)]`}
                                    />
                                    {count > 1 && (
                                        <span className="text-[30px] font-light tabular-nums text-white/85">
                                            ×{count}
                                        </span>
                                    )}
                                </motion.span>
                            )}

                            {text && (
                                <span
                                    className={`mt-4 line-clamp-5 break-words font-serif leading-snug text-white ${
                                        parts.length > 0 ? 'text-[26px]' : 'text-[32px]'
                                    }`}
                                >
                                    {text}
                                </span>
                            )}
                        </motion.div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default WatchSpotlight;
