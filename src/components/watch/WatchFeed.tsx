import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { CueParts, FaceStack, PartGlyph, memberTint, partLabel } from './primitives';
import { GLASS } from './ui';
import { formatTimecode } from '../../watch/clock';
import type { FeedItem } from '../../watch/cues';
import type { CustomReaction, WatchCue } from '../../types/watchAlong';

interface WatchFeedProps {
    /** Only what has happened by now, oldest first. */
    items: FeedItem[];
    /** The viewer's start mark; cues before it are "before the film". */
    viewerStart: number | null;
    library: CustomReaction[];
    /** The viewer's own name, so their lines say "You". */
    me: string | null;
    /** Opens one of the viewer's own cues for editing. */
    onEditOwn?: (cue: WatchCue) => void;
    onSeek: (t: number) => void;
    /** Announce arrivals to a screen reader. */
    announce: boolean;
    dimmed: boolean;
}

/** How many of the latest lines the feed keeps drawn. Scrolling up reads further back. */
const KEEP = 80;

/** Older lines fade, down to this. */
const FLOOR = 0.42;

/** More arrivals than this at once is a jump in time, not the film playing: no fanfare. */
const FANFARE_LIMIT = 5;

const ARRIVE = { type: 'spring', stiffness: 240, damping: 26, mass: 0.9 } as const;

/** How long a new line stays at full strength, even when the screen has dimmed, before settling. */
const HOT_MS = 2600;

/** A small stable number from a string, so a line's floating emoji drift the same way on every render. */
const hash = (text: string): number => {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(h);
};

/**
 * Copies of a new reaction's emoji that rise from the line and fade, the way
 * reactions float up on a live stream. Two or three, drifting a little apart.
 */
const FloatUp = ({ parts, seed }: { parts: string[]; seed: string }): JSX.Element => {
    const picks = parts.length === 1 ? [parts[0], parts[0], parts[0]] : parts.slice(0, 3);
    const base = hash(seed);
    return (
        <span className="pointer-events-none absolute left-[3.4rem] top-7 z-10" aria-hidden="true">
            {picks.map((part, k) => {
                const dx = ((base >> (k * 3)) % 36) - 18 + (k - 1) * 14;
                const rotate = ((base >> (k * 2)) % 30) - 15;
                return (
                    <motion.span
                        key={k}
                        className="absolute left-0 top-0 block h-7 w-7"
                        initial={{ opacity: 0, x: 0, y: 0, scale: 0.5, rotate: 0 }}
                        animate={{
                            opacity: [0, 1, 1, 0],
                            x: dx,
                            y: -96 - k * 18,
                            scale: [0.5, 1.2, 1.05, 0.9],
                            rotate,
                        }}
                        transition={{
                            duration: 1.9,
                            delay: 0.12 + k * 0.16,
                            ease: [0.22, 1, 0.36, 1],
                            opacity: {
                                duration: 1.9,
                                delay: 0.12 + k * 0.16,
                                times: [0, 0.12, 0.6, 1],
                            },
                        }}
                    >
                        <PartGlyph
                            part={part}
                            className="h-7 w-7 max-w-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
                        />
                    </motion.span>
                );
            })}
        </span>
    );
};

const names = (members: string[], me: string | null): string =>
    members.map((member) => (member === me ? 'You' : member)).join(', ');

/**
 * The club's reactions as they happen. Each line arrives at its moment at the
 * foot of the feed: it rises out of a slight blur, its emoji pop, and a soft
 * light blooms behind it and fades, enough to catch the eye from the corner of
 * a film without pulling it away. The lines above glide up to make room and
 * dim as they age. Nothing ahead of the clock is drawn, so nothing is spoiled.
 *
 * Follows the newest line until the reader scrolls up, then offers a way back.
 */
const WatchFeed = ({
    items,
    viewerStart,
    library,
    me,
    onEditOwn,
    onSeek,
    announce,
    dimmed,
}: WatchFeedProps): JSX.Element => {
    const reduceMotion = useReducedMotion();
    const scroller = useRef<HTMLDivElement>(null);
    const [following, setFollowing] = useState(true);
    const shown = items.slice(-KEEP);
    const lastKey = shown[shown.length - 1]?.key;

    // Which lines arrived since the last render, and so get the entrance.
    const seen = useRef<Set<string>>(new Set(items.map((item) => item.key)));
    const fresh = useRef<Set<string>>(new Set());
    const arrivedAt = useRef<Map<string, number>>(new Map());
    const arrived = items.filter((item) => !seen.current.has(item.key));
    if (arrived.length > 0) {
        const fanfare = arrived.length <= FANFARE_LIMIT;
        fresh.current = fanfare ? new Set(arrived.map((item) => item.key)) : new Set();
        const at = Date.now();
        arrived.forEach((item) => {
            seen.current.add(item.key);
            if (fanfare) arrivedAt.current.set(item.key, at);
        });
    }
    const renderedAt = Date.now();

    // Re-render once the newest line's moment in the light is over, so it
    // settles even while the clock is paused and nothing else redraws.
    const [, settle] = useState(0);
    useEffect(() => {
        if (arrivedAt.current.size === 0) return;
        const timer = window.setTimeout(() => settle((n) => n + 1), HOT_MS + 50);
        return () => window.clearTimeout(timer);
    }, [lastKey]);

    useLayoutEffect(() => {
        const el = scroller.current;
        if (el && following)
            el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
    }, [lastKey, following, shown.length, reduceMotion]);

    // A seek backwards takes lines away; let them come back with fanfare if the film replays them.
    useEffect(() => {
        const present = new Set(items.map((item) => item.key));
        seen.current.forEach((key) => {
            if (!present.has(key)) seen.current.delete(key);
        });
    }, [items]);

    const onScroll = () => {
        const el = scroller.current;
        if (!el) return;
        setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 64);
    };

    const labelFor = (part: string) => partLabel(part, library);
    const latest = items[items.length - 1];

    return (
        <div className="relative min-h-0 flex-1">
            <motion.div
                ref={scroller}
                layoutScroll
                onScroll={onScroll}
                className="h-full overflow-y-auto overscroll-contain px-5 [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_92%,transparent)] [scrollbar-width:none]"
            >
                <ol className="flex min-h-full flex-col justify-end gap-4 pb-6 pt-24">
                    <AnimatePresence initial={false}>
                        {shown.map((item, i) => {
                            const age = shown.length - 1 - i;
                            const isFresh = fresh.current.has(item.key);
                            const hot =
                                renderedAt - (arrivedAt.current.get(item.key) ?? 0) < HOT_MS;
                            const strength = hot
                                ? 1
                                : Math.max(FLOOR, 1 - age * 0.11) * (dimmed ? 0.6 : 1);
                            const tint = memberTint(item.members[0]);
                            const celebrate = isFresh && !reduceMotion;
                            const before = viewerStart !== null && item.at < viewerStart;
                            const { cue } = item;

                            return (
                                <motion.li
                                    key={item.key}
                                    layout={reduceMotion ? false : 'position'}
                                    initial={
                                        isFresh
                                            ? reduceMotion
                                                ? { opacity: 0 }
                                                : {
                                                      opacity: 0,
                                                      y: 22,
                                                      scale: 0.96,
                                                      filter: 'blur(8px)',
                                                  }
                                            : false
                                    }
                                    animate={{
                                        opacity: strength,
                                        y: 0,
                                        scale: 1,
                                        filter: 'blur(0px)',
                                    }}
                                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                                    transition={{
                                        ...ARRIVE,
                                        opacity: { duration: isFresh ? 0.5 : 0.8, ease: 'easeOut' },
                                        filter: { duration: 0.45, ease: 'easeOut' },
                                    }}
                                    className="relative"
                                >
                                    {celebrate && (
                                        <>
                                            {/* A bloom in the member's colour, swelling then fading. */}
                                            <motion.span
                                                aria-hidden="true"
                                                className="pointer-events-none absolute -inset-x-5 -inset-y-4 rounded-3xl"
                                                style={{
                                                    background: `radial-gradient(ellipse at 12% 50%, rgba(${tint}, 0.32), rgba(${tint}, 0.08) 45%, transparent 75%)`,
                                                }}
                                                initial={{ opacity: 0, scale: 0.96 }}
                                                animate={{
                                                    opacity: [0, 1, 0],
                                                    scale: [0.96, 1, 1.02],
                                                }}
                                                transition={{
                                                    duration: 2.6,
                                                    times: [0, 0.14, 1],
                                                    ease: 'easeOut',
                                                }}
                                            />
                                            {/* A line of the same colour drawn down the left edge. */}
                                            <motion.span
                                                aria-hidden="true"
                                                className="pointer-events-none absolute -left-3 bottom-1 top-1 w-[2px] origin-top rounded-full"
                                                style={{
                                                    background: `rgb(${tint})`,
                                                    boxShadow: `0 0 12px rgba(${tint}, 0.8)`,
                                                }}
                                                initial={{ scaleY: 0, opacity: 1 }}
                                                animate={{ scaleY: 1, opacity: [1, 1, 0] }}
                                                transition={{
                                                    scaleY: {
                                                        duration: 0.45,
                                                        ease: [0.22, 1, 0.36, 1],
                                                    },
                                                    opacity: { duration: 2.4, times: [0, 0.55, 1] },
                                                }}
                                            />
                                            {/* One ring sent out from their face. */}
                                            <motion.span
                                                aria-hidden="true"
                                                className="pointer-events-none absolute left-0 top-0.5 h-8 w-8 rounded-full border-2"
                                                style={{ borderColor: `rgba(${tint}, 0.9)` }}
                                                initial={{ scale: 1, opacity: 0.9 }}
                                                animate={{ scale: 2.1, opacity: 0 }}
                                                transition={{
                                                    duration: 1.1,
                                                    ease: 'easeOut',
                                                    delay: 0.05,
                                                }}
                                            />
                                            {cue.parts.length > 0 && (
                                                <FloatUp parts={cue.parts} seed={item.key} />
                                            )}
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            item.own && onEditOwn ? onEditOwn(cue) : onSeek(item.at)
                                        }
                                        title={
                                            item.own
                                                ? 'Edit your reaction'
                                                : `Go to ${formatTimecode(item.at)}`
                                        }
                                        className="relative flex w-full items-start gap-3 rounded-2xl text-left"
                                    >
                                        <span className="pt-0.5">
                                            <FaceStack members={item.members} size="h-8 w-8" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-baseline gap-2 text-[12px] leading-none">
                                                <span
                                                    className={`font-medium transition-colors duration-700 ${hot ? 'text-white' : 'text-white/70'}`}
                                                >
                                                    {names(item.members, me)}
                                                </span>
                                                <span className="tabular-nums text-white/30">
                                                    {before
                                                        ? 'before the film'
                                                        : formatTimecode(item.at)}
                                                </span>
                                            </span>
                                            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                                                {cue.parts.length > 0 && (
                                                    <motion.span
                                                        initial={
                                                            celebrate
                                                                ? { scale: 0.3, rotate: -14 }
                                                                : false
                                                        }
                                                        animate={{ scale: 1, rotate: 0 }}
                                                        transition={{
                                                            type: 'spring',
                                                            stiffness: 460,
                                                            damping: 11,
                                                            mass: 0.8,
                                                            delay: 0.1,
                                                        }}
                                                        className="origin-left"
                                                    >
                                                        <CueParts
                                                            parts={cue.parts}
                                                            count={cue.count}
                                                            labelFor={labelFor}
                                                            size={
                                                                cue.parts.length === 1 && !cue.text
                                                                    ? 'h-9 w-9'
                                                                    : 'h-7 w-7'
                                                            }
                                                        />
                                                    </motion.span>
                                                )}
                                                {cue.text && (
                                                    <span className="min-w-0 break-words font-serif text-[17px] leading-snug text-white/90">
                                                        {cue.text}
                                                    </span>
                                                )}
                                            </span>
                                        </span>
                                    </button>
                                </motion.li>
                            );
                        })}
                    </AnimatePresence>
                </ol>
            </motion.div>

            <AnimatePresence>
                {!following && (
                    <motion.button
                        type="button"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 8 }}
                        onClick={() => setFollowing(true)}
                        className={`${GLASS} absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[13px] text-white/85`}
                    >
                        Back to now
                    </motion.button>
                )}
            </AnimatePresence>

            {announce && (
                <p className="sr-only" aria-live="polite">
                    {latest
                        ? `${names(latest.members, me)}: ${[...latest.cue.parts.map(labelFor), latest.cue.text ?? ''].join(' ')}`
                        : ''}
                </p>
            )}
        </div>
    );
};

export default WatchFeed;
