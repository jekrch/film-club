import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent, type Variants } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
    ChevronLeftIcon,
    ChevronRightIcon,
    PauseIcon,
    PlayIcon,
    SpeakerWaveIcon,
    SpeakerXMarkIcon,
    XMarkIcon,
} from '@heroicons/react/24/solid';
import type { FrameImage } from '../../utils/frameSources';
import { useMarquee } from '../../hooks/useMarquee';
import { prefersReducedMotion } from '../../utils/motion';
import FilmReel from './FilmReel';
import LeaveDialog from './LeaveDialog';
import Mosaic from './Mosaic';
import StillsBackdrop from './StillsBackdrop';
import StoryProgress from './StoryProgress';
import { depart, land, type Departures } from './handoff';
import { preloadSlide, type SlideImage } from './preload';
import { ArrivalContext, PlayingContext, ReadingContext, SettledContext } from './slideClock';
import { countWords, readingHold } from './slides/format';
import { FaceStack } from './slides/shared';

export interface StorySlide {
    /** Stable across renders; names the slide in the address. */
    id: string;
    node: React.ReactNode;
    /** How strongly the year's art shows behind this slide, 0–1. Faint by default. */
    artStrength?: number;
    /**
     * Stills of the film this slide features. When there are any they play
     * behind the slide in place of the year's wall of art.
     */
    stills?: string[];
    /**
     * Let the stills fill the screen, nearly at full strength and darkened only
     * along the bottom, where a hero slide sets its words.
     */
    hero?: boolean;
    /**
     * Stills for this slide's reel of film. On anything wider than a phone the
     * reel runs through the bottom bar, between the controls and the player;
     * slides without one show the year's stills there. (On a phone the slide
     * draws the reel itself, at its top.)
     */
    reel?: string[];
    /**
     * The posters and faces the slide shows, to be decoded while the slide
     * before it is up, along with its stills and reel (see `preloadSlide`).
     */
    images?: SlideImage[];
    /**
     * The least the slide holds when the deck is playing itself, for one that
     * plays out on a timeline of its own. The deck otherwise times each slide
     * by what's on it (see `readingHold`), and holds it the longer of the two.
     */
    holdMs?: number;
    /**
     * A deck playing itself stops here and leaves moving on to the reader:
     * for a keepsake, which plays its own tour while the deck waits on it
     * (see `PlayingContext`).
     */
    stop?: boolean;
}

const CONTROL =
    'rounded-full bg-slate-950/70 p-2 text-slate-200 ring-1 ring-slate-100/20 backdrop-blur-sm transition-colors hover:text-slate-50 disabled:opacity-30 sm:p-2.5';

/**
 * Where the reader is: "3 / 13". The number rolls the way the reader moved,
 * up going on and down going back.
 */
const Counter: React.FC<{ index: number; count: number; direction: number; still: boolean }> = ({
    index,
    count,
    direction,
    still,
}) => (
    <span className="ml-1 flex items-baseline whitespace-nowrap font-sans text-xs tabular-nums text-slate-300">
        <span className="relative inline-flex overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout" custom={direction}>
                <motion.span
                    key={index}
                    custom={direction}
                    variants={still ? undefined : ROLL}
                    initial="enter"
                    animate="shown"
                    exit="gone"
                >
                    {index + 1}
                </motion.span>
            </AnimatePresence>
        </span>
        &nbsp;/ {count}
    </span>
);

/** The counter's number rolling over, by the way the reader moved: 1 on, -1 back. */
const ROLL: Variants = {
    enter: (direction: number) => ({ transform: `translateY(${direction >= 0 ? 100 : -100}%)` }),
    shown: {
        transform: 'translateY(0%)',
        transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] },
    },
    gone: (direction: number) => ({
        transform: `translateY(${direction >= 0 ? -100 : 100}%)`,
        transition: { duration: 0.22, ease: [0.4, 0, 1, 1] },
    }),
};

/** The play and pause icons turning into each other: a quick turn and fade. */
const SWAP = {
    initial: { opacity: 0, transform: 'rotate(-90deg) scale(0.6)' },
    animate: { opacity: 1, transform: 'rotate(0deg) scale(1)' },
    exit: { opacity: 0, transform: 'rotate(90deg) scale(0.6)' },
    transition: { duration: 0.18 },
} as const;

/**
 * The year's posters and stills drifting behind the bottom bar, darkened most
 * on the left where the controls sit and least toward the player.
 */
const BarArt: React.FC<{ art: FrameImage[] }> = ({ art }) => {
    const row = art.length < 12 ? [...art, ...art, ...art] : art;
    const marquee = useMarquee(row.length);
    if (!art.length) return null;
    return (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div
                ref={marquee.ref}
                className={`flex h-full w-max gap-1 py-1 ${marquee.className}`}
                style={marquee.style}
            >
                {[...row, ...row].map((image, i) => (
                    <img
                        key={`${image.url}-${i}`}
                        src={image.url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className={`h-full shrink-0 rounded-[2px] object-cover opacity-45 ${
                            image.kind === 'poster' ? 'aspect-[2/3]' : 'aspect-video'
                        }`}
                    />
                ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/55 to-slate-950/30" />
        </div>
    );
};

/**
 * The bar's height, safe area aside: one row of controls, whether or not
 * there's music. Also the player's own size: see `SoundtrackDock`.
 */
export const BAR_PLAIN = 64;

/** A point on the screen, in CSS pixels from the viewport's top left. */
export interface IrisOrigin {
    x: number;
    y: number;
}

/**
 * The deck's way in and out: an iris, opening out of the play control on the
 * cover and closing back into it. With no origin (a link straight to a slide)
 * it opens from the middle of the screen.
 */
const irisAt = (origin: IrisOrigin | null, open: boolean): string => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = origin?.x ?? w / 2;
    const y = origin?.y ?? h / 2;
    // Open is just past the farthest corner, so the circle's edge is off screen.
    const r = open ? Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y))) + 2 : 0;
    return `circle(${r}px at ${x}px ${y}px)`;
};

/** Slow out of the gate and slow into place: a lens, not a wipe. */
const IRIS_EASE = [0.76, 0, 0.24, 1] as const;
const IRIS_OPEN_S = 0.9;
const IRIS_CLOSE_S = 0.65;

/**
 * Keyframed both ways, so the clip can be dropped once open (`transitionEnd`)
 * and a resized window never finds the deck cut off at the old size.
 */
const IRIS: Variants = {
    shut: (origin: IrisOrigin | null) => ({ clipPath: irisAt(origin, false) }),
    open: (origin: IrisOrigin | null) => ({
        clipPath: [irisAt(origin, false), irisAt(origin, true)],
        transition: { duration: IRIS_OPEN_S, ease: IRIS_EASE },
        transitionEnd: { clipPath: 'none' },
    }),
    closing: (origin: IrisOrigin | null) => ({
        clipPath: [irisAt(origin, true), irisAt(origin, false)],
        transition: { duration: IRIS_CLOSE_S, ease: IRIS_EASE },
    }),
};

/** Reduced motion: a short fade, in and out. */
const FADE: Variants = {
    shut: { opacity: 0 },
    open: { opacity: 1, transition: { duration: 0.25 } },
    closing: { opacity: 0, transition: { duration: 0.2 } },
};

/**
 * Inside the iris the deck settles from a touch larger, as if the lens were
 * still finding focus, and eases back out the same way as it closes.
 *
 * Written as whole `transform`s, not Motion's `scale`, so the browser runs it
 * on the compositor: the deck is drawn once at its largest and scaled as a
 * picture, staying sharp and smooth, rather than redrawn, wall and all, on
 * every frame. Keyframed from a stated start each way, since the open deck's
 * transform is `none`, which Motion can't animate from. Dropped once open,
 * so the deck isn't a containing block for anything fixed inside it.
 */
const SETTLE: Variants = {
    shut: { transform: 'scale(1.08)', opacity: 0.4 },
    open: {
        transform: ['scale(1.08)', 'scale(1)'],
        opacity: 1,
        transition: { duration: IRIS_OPEN_S + 0.2, ease: [0.22, 1, 0.36, 1] },
        transitionEnd: { transform: 'none' },
    },
    closing: {
        transform: ['scale(1)', 'scale(1.05)'],
        opacity: 0.6,
        transition: { duration: IRIS_CLOSE_S, ease: IRIS_EASE },
    },
};

/** How far a slide drifts as it comes and goes, in px, the way the reader is moving. */
const DRIFT_PX = 24;

/**
 * A slide coming and going. Coming, it fades up a beat behind the one leaving,
 * drifting in from the side the reader is heading toward; leaving, it drifts
 * off the other way, its lines going first and its headline last (see
 * `leaveMotion`), the slide itself fading only once they've begun. The two
 * never sit at full strength together. `custom` is the direction: 1 forward,
 * -1 back, 0 for none (the first slide).
 *
 * Opacity and a translate, both of which the compositor runs; scaling the
 * slide as well drew its type and posters soft and shimmering until it
 * settled. The translate is dropped once in, so the slide isn't a containing
 * block for anything fixed inside it.
 */
const SLIDE: Variants = {
    enter: (direction: number) => ({
        opacity: 0,
        transform: `translateX(${direction * DRIFT_PX}px)`,
    }),
    shown: {
        opacity: 1,
        transform: 'translateX(0px)',
        transition: { duration: 0.7, delay: 0.25, ease: [0.22, 1, 0.36, 1] },
        transitionEnd: { transform: 'none' },
    },
    gone: (direction: number) => ({
        opacity: 0,
        transform: ['translateX(0px)', `translateX(${-direction * DRIFT_PX}px)`],
        transition: {
            opacity: { duration: 0.2, delay: 0.14, ease: 'easeIn' },
            transform: { duration: 0.34, ease: [0.4, 0, 1, 1] },
        },
    }),
};

/** Reduced motion: cuts. */
const CUT: Variants = {
    enter: { opacity: 1 },
    shown: { opacity: 1, transition: { duration: 0 } },
    gone: { opacity: 0, transition: { duration: 0 } },
};

/**
 * A tap this close to a slide's last line arriving, in seconds, moves on
 * rather than finishing the slide: there's nothing left worth landing early.
 */
const FINISH_GRACE_S = 0.3;

/** The art behind a slide that doesn't ask for more: there, but under the words. */
const QUIET_ART = 0.14;

/**
 * How long a featured film's stills take to come up behind a slide, and to
 * go: they go quicker than they come, so the last film is out of the room by
 * the time the next slide's words are in (see SLIDE), never behind them.
 */
const STILLS_IN_S = 0.9;
const STILLS_OUT_S = 0.55;

interface StoryProps {
    slides: StorySlide[];
    /** The year's posters and stills, shown behind every slide. */
    art: FrameImage[];
    index: number;
    onIndexChange: (index: number) => void;
    onClose: () => void;
    accent: string;
    /**
     * Whose deck this is: the member, or the club's roster. Their faces lead
     * the progress bar on every slide.
     */
    faces?: { name: string; color?: string }[];
    /**
     * The music, when there is any. Its player sits in the bar along the
     * bottom, and the slides end above the bar so nothing is drawn under it.
     */
    music?: {
        label: string;
        /** Switched off: no player, no bay, and the bar is as short as without music. */
        off: boolean;
        onToggleOff: () => void;
        /** Play was refused, or let through only muted: the reader has to tap the video. */
        blocked: boolean;
    };
    /** Called when the reader holds the deck, and again when they let go. */
    onHold?: (held: boolean) => void;
    /**
     * Where the iris opens from: the cover's play control. Closing, the page
     * passes the point to close into through `AnimatePresence`'s `custom`.
     */
    origin?: IrisOrigin | null;
}

/** Where the deck's links can go without asking: another retrospective. */
const RETROSPECTIVE_PREFIX = '/retrospective/';

/**
 * Where a link in a slide would take the reader, if that's out of the
 * retrospective and in this tab; null for anything to let through. Routes live
 * in the hash, so a Link's href is `#/films/…`.
 */
const leavingFor = (event: React.MouseEvent): string | null => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return null;
    }
    const anchor = (event.target as Element).closest('a[href]');
    if (!anchor || (anchor.getAttribute('target') ?? '_self') !== '_self') return null;
    const href = anchor.getAttribute('href') ?? '';
    if (href.startsWith('#')) {
        const path = href.slice(1);
        return path.startsWith(RETROSPECTIVE_PREFIX) ? null : path;
    }
    return (anchor as HTMLAnchorElement).href;
};

/**
 * How long a slide holds when the deck is playing itself, until the deck has
 * read it: only ever for the moment between a slide arriving and its layout
 * effect, which is before anything is painted.
 */
const SLIDE_MS = 11000;

/**
 * Each slide's reporter for when its lines finish coming in (see
 * `useArrival`), with the latest it has heard, by the slide's node: a new deck
 * is new nodes, so nothing is carried over from another report's slide of the
 * same name. One function per slide, so the lines don't report again on every
 * render.
 */
interface Arrivals {
    latest: WeakMap<object, number>;
    reporters: WeakMap<object, (seconds: number) => void>;
}

const reporterFor = (arrivals: Arrivals, node: object): ((seconds: number) => void) => {
    let report = arrivals.reporters.get(node);
    if (!report) {
        report = (seconds: number) =>
            arrivals.latest.set(node, Math.max(arrivals.latest.get(node) ?? 0, seconds));
        arrivals.reporters.set(node, report);
    }
    return report;
};

/** The slide's words as the reader sees them: `innerText` leaves out what's hidden. */
const visibleText = (element: HTMLElement): string =>
    element.innerText ?? element.textContent ?? '';
/** The first slides of a visit that nudge a reader who hasn't moved on yet. */
const NUDGE_SLIDES = 3;
/** How long after a slide has landed its nudge comes, in seconds. */
const NUDGE_AFTER_S = 2.5;

/**
 * A way on, for a reader who hasn't found it: once a slide is in, a faint
 * chevron at the right edge leans that way twice, then stays, barely there,
 * until the reader taps, swipes or presses a key, after which it's gone for
 * the rest of the visit.
 */
const Nudge: React.FC<{ delay: number; still: boolean }> = ({ delay, still }) => (
    <motion.div
        className="pointer-events-none absolute inset-y-0 right-1 z-10 flex items-center sm:right-3"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: still ? 0.4 : [0, 0.75, 0.75, 0.3] }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
        transition={{ duration: still ? 0.3 : 2.2, delay, times: [0, 0.2, 0.8, 1] }}
    >
        <motion.span
            className="block text-slate-100"
            animate={
                still
                    ? undefined
                    : { transform: ['translateX(0px)', 'translateX(6px)', 'translateX(0px)'] }
            }
            transition={{ duration: 0.7, delay: delay + 0.4, repeat: 1, ease: 'easeInOut' }}
        >
            <ChevronRightIcon className="h-8 w-8 sm:h-10 sm:w-10" />
        </motion.span>
    </motion.div>
);

/** Held this long, a press is a pause rather than a tap. */
const HOLD_MS = 250;
/** Moved this far sideways, a press is a swipe. */
const SWIPE_PX = 50;

/**
 * The full-screen deck: one slide at a time, a progress bar along the top, and
 * a close control in the corner every story app puts it.
 *
 * The reader moves through it by hand unless they ask otherwise: tap
 * anywhere to go on (never back), swipe, use the arrow keys
 * and space, or the arrows in the corner. The play control beside them sets the
 * deck going by itself, a slide every few seconds, and pauses it again; holding
 * a slide pauses it too. Moving by hand while it plays restarts the slide's
 * clock rather than fighting it. Reduced motion makes the transitions cuts.
 *
 * A slide plays its lines in the first time it's shown. A tap (or the arrow
 * key, or the next control) while it's still playing lands the rest at once
 * instead of moving on, so an eager reader never skips a slide's payoff; the
 * next tap moves on. A slide the reader comes back to is simply there, played.
 */
const Story: React.FC<StoryProps> = ({
    slides,
    art,
    index,
    onIndexChange,
    onClose,
    accent,
    faces,
    music,
    onHold,
    origin = null,
}) => {
    // The player and its bay are there only while the music is on.
    const player = !!music && !music.off;
    const [still] = useState(prefersReducedMotion);
    // False while the iris closes: the deck is on its way out and takes no input.
    const present = useIsPresent();
    /** Off until the reader turns it on: the deck waits on them by default. */
    const [autoplay, setAutoplay] = useState(false);
    const [held, setHeld] = useState(false);
    /** True while the reader has something open to read on the slide (see `useReading`). */
    const [reading, setReading] = useState(false);
    const [lastTouch, setLastTouch] = useState(0);
    const press = useRef<{ x: number; y: number; timer: number; held: boolean } | null>(null);
    /** A link out of the retrospective, waiting on the reader to confirm it. */
    const [leaving, setLeaving] = useState<string | null>(null);
    const navigate = useNavigate();

    // Which slides have been seen, and which way the reader last moved: kept
    // up as the index changes, however it changes (a tap, the address, the
    // browser's back), and started over for a new deck.
    const [shown, setShown] = useState(() => ({
        slides,
        index,
        seen: new Set<unknown>(),
        direction: 0,
    }));
    let view = shown;
    if (shown.slides !== slides) {
        view = { slides, index, seen: new Set(), direction: 0 };
    } else if (shown.index !== index) {
        view = {
            slides,
            index,
            seen: new Set(shown.seen).add(slides[shown.index]?.node),
            direction: Math.sign(index - shown.index),
        };
    }
    if (view !== shown) setShown(view);

    // A link in a slide that leaves the retrospective asks first; the
    // closing slides' links to other retrospectives just go.
    const onClickCapture = (event: React.MouseEvent) => {
        const destination = leavingFor(event);
        if (destination === null) return;
        // Prevented here, Link sees it and doesn't navigate.
        event.preventDefault();
        setLeaving(destination);
    };
    const stay = useCallback(() => setLeaving(null), []);
    const leave = () => {
        if (leaving === null) return;
        if (leaving.startsWith('/')) navigate(leaving);
        else window.location.assign(leaving);
    };

    /** Anything carried from the slide being left, waiting for the next to be laid out. */
    const departures = useRef<{ from: Departures; returning: boolean } | null>(null);
    /** Calls off whatever is mid-flight. */
    const grounded = useRef<(() => void) | null>(null);
    const deckRef = useRef<HTMLDivElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    const layerRef = useRef<HTMLDivElement>(null);
    const slideElements = useRef(new Map<string, HTMLElement>());

    const go = useCallback(
        (next: number) => {
            if (next < 0 || next >= slides.length || next === index) return;
            grounded.current?.();
            grounded.current = null;
            departures.current = still
                ? null
                : {
                      from: depart(slideElements.current.get(slides[index].id), barRef.current),
                      returning: view.seen.has(slides[next].node),
                  };
            onIndexChange(next);
        },
        [index, slides, onIndexChange, still, view.seen]
    );

    const touched = useCallback(() => setLastTouch(Date.now()), []);

    const slide = slides[index];
    // A slide is held for as long as it takes to read: measured once it's
    // mounted, from when its lines said they'd be in and the words it shows.
    // A settled slide's lines are all in from the start.
    const arrivals = useRef<Arrivals>({ latest: new WeakMap(), reporters: new WeakMap() });
    const [measured, setMeasured] = useState<{
        node: unknown;
        ms: number;
        /** When its last line is in, in ms from the slide's start. */
        landsMs: number;
    } | null>(null);
    const slideNode = slide.node as object;
    /** Played before, or landed early by a tap: everything on it simply there. */
    const settled = view.seen.has(slideNode);
    useLayoutEffect(() => {
        const element = slideElements.current.get(slide.id);
        if (!element) return;
        const arrives = settled ? 0 : (arrivals.current.latest.get(slideNode) ?? 0);
        setMeasured({
            node: slideNode,
            ms: readingHold(arrives, countWords(visibleText(element)), still || settled),
            landsMs: still ? 0 : arrives * 1000,
        });
    }, [slide.id, slideNode, still, settled]);
    const readMs = measured?.node === slideNode ? measured.ms : SLIDE_MS;
    /** By hand, the progress bar fills as the slide's lines come in; null until that's known. */
    const landsMs = measured?.node === slideNode ? measured.landsMs : null;

    // When the slide began playing in, to tell a tap that should land the
    // rest of it from one that should move on.
    const playingSince = useRef(0);
    useLayoutEffect(() => {
        playingSince.current = performance.now();
    }, [slideNode]);

    // Once this slide has landed, and so has nothing left to stutter, the next
    // one's images are fetched and decoded, so none of them pops in partway
    // through its own entrance.
    const next = slides[index + 1];
    useEffect(() => {
        if (!next) return;
        const landsIn = settled || still ? 0 : (arrivals.current.latest.get(slideNode) ?? 0);
        const timer = window.setTimeout(() => preloadSlide(next), landsIn * 1000);
        return () => window.clearTimeout(timer);
    }, [next, slideNode, settled, still]);

    /** Lands everything still to come on this slide. */
    const finish = useCallback(
        () => setShown((s) => ({ ...s, seen: new Set(s.seen).add(slideNode) })),
        [slideNode]
    );

    /** On, by the reader's hand: lands the slide first if it's still coming in. */
    const forward = useCallback(() => {
        if (!settled && !still) {
            const due = arrivals.current.latest.get(slideNode) ?? 0;
            if (performance.now() - playingSince.current < (due - FINISH_GRACE_S) * 1000) {
                finish();
                return;
            }
        }
        go(index + 1);
    }, [settled, still, slideNode, finish, go, index]);

    // Keyboard.
    useEffect(() => {
        if (leaving !== null || !present) return;
        const onKey = (event: KeyboardEvent) => {
            const target = event.target as Element | null;
            // Typing in a field on a slide (a team's new name, say) is typing,
            // and the arrows in a set of tabs (the closing card's faces) move
            // between its tabs.
            if (
                event.key !== 'Escape' &&
                target?.closest?.('input, textarea, select, [role="tablist"]')
            ) {
                return;
            }
            // Space on a focused control presses it.
            if (event.key === ' ' && target?.closest?.('button, a[href]')) return;
            if (event.key === 'ArrowRight' || event.key === ' ') {
                event.preventDefault();
                touched();
                forward();
            } else if (event.key === 'ArrowLeft') {
                event.preventDefault();
                touched();
                go(index - 1);
            } else if (event.key === 'Escape') {
                onClose();
            } else if (event.key === 'p' || event.key === 'k') {
                setAutoplay((on) => !on);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [go, forward, index, onClose, touched, leaving, present]);

    // Once the next slide is in the page, carry over anything it shares with
    // the last. A frame later, so it has laid itself out (squeezed to fit,
    // say) before anything is measured.
    useLayoutEffect(() => {
        const pending = departures.current;
        departures.current = null;
        if (!pending?.from.size) return;
        const frame = requestAnimationFrame(() => {
            const layer = layerRef.current;
            const deck = deckRef.current;
            if (!layer || !deck) return;
            grounded.current = land(
                pending.from,
                slideElements.current.get(slide.id),
                barRef.current,
                layer,
                deck,
                pending.returning
            );
        });
        return () => cancelAnimationFrame(frame);
    }, [slide.id, slideNode]);
    useEffect(() => () => grounded.current?.(), []);

    // Moving on by itself, when asked to. It stops at the last slide. A
    // settled slide is held only as long as it takes to read.
    /** Playing itself and not held up by anything: what a slide's own tour plays on. */
    const playing = autoplay && !held && !reading && leaving === null && present;
    const running = playing && index < slides.length - 1 && !slide.stop;
    const holdMs = settled ? readMs : Math.max(readMs, slide.holdMs ?? 0);
    useEffect(() => {
        if (!running) return;
        const timer = window.setTimeout(() => go(index + 1), holdMs);
        return () => window.clearTimeout(timer);
    }, [running, index, lastTouch, go, holdMs]);

    const setHolding = (value: boolean) => {
        setHeld(value);
        onHold?.(value);
    };

    const onPointerDown = (event: React.PointerEvent) => {
        if (
            (event.target as Element).closest(
                'a, button, iframe, [data-deck-bar], [data-deck-dialog], [data-deck-explore]'
            )
        )
            return;
        const timer = window.setTimeout(() => {
            if (press.current) {
                press.current.held = true;
                setHolding(true);
            }
        }, HOLD_MS);
        press.current = { x: event.clientX, y: event.clientY, timer, held: false };
    };

    const onPointerUp = (event: React.PointerEvent) => {
        const start = press.current;
        press.current = null;
        if (!start) return;
        window.clearTimeout(start.timer);
        if (start.held) {
            setHolding(false);
            return;
        }
        touched();
        const dx = event.clientX - start.x;
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(event.clientY - start.y)) {
            go(dx < 0 ? index + 1 : index - 1);
            return;
        }
        forward();
    };

    const onPointerCancel = () => {
        if (press.current) window.clearTimeout(press.current.timer);
        if (press.current?.held) setHolding(false);
        press.current = null;
    };

    const stills = slide.stills?.filter(Boolean) ?? [];
    // One reel for the whole deck, fed by each slide in turn. In the bar it
    // runs the slide's stills, or the year's on a slide without its own; on a
    // phone it shows only on a slide that asks for it, and keeps the last
    // one's stills while it's hidden, so it comes back where it left off.
    const yearStills = art.filter((a) => a.kind === 'still').map((a) => a.url);
    const barReel = slide.reel?.length ? slide.reel : yearStills;
    const phoneReel =
        slides
            .slice(0, index + 1)
            .reverse()
            .find((s) => s.reel?.length)?.reel ?? [];

    // One wall of art for the whole deck, brightening and dimming with the
    // slide, so moving on changes the words and not the room they're in.
    return (
        <motion.div
            className={`fixed inset-0 z-[70] touch-pan-y select-none overflow-hidden bg-page pt-[env(safe-area-inset-top)] ${
                present ? '' : 'pointer-events-none'
            }`}
            style={{
                ['--bar' as string]: `calc(${BAR_PLAIN}px + env(safe-area-inset-bottom))`,
            }}
            role="region"
            aria-roledescription="slideshow"
            aria-label="Retrospective"
            ref={deckRef}
            custom={origin}
            variants={still ? FADE : IRIS}
            initial="shut"
            animate="open"
            exit="closing"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onClickCapture={onClickCapture}
            onContextMenu={(event) => event.preventDefault()}
        >
            {/* Everything but the leave dialog, settling into focus as the iris opens. */}
            <motion.div className="absolute inset-0" variants={still ? undefined : SETTLE}>
                <motion.div
                    className="absolute inset-0"
                    initial={false}
                    animate={{ opacity: stills.length ? 0.06 : (slide.artStrength ?? QUIET_ART) }}
                    transition={{ duration: still ? 0 : STILLS_IN_S, ease: 'easeInOut' }}
                >
                    <Mosaic images={art} strength={1} />
                </motion.div>

                {/* A featured film's own frames, dissolving in over the wall. Keyed
                on the slide, so two film slides in a row cross-dissolve. */}
                <AnimatePresence initial={false}>
                    {stills.length > 0 && (
                        <motion.div
                            key={slide.id}
                            className="absolute inset-0"
                            initial={still ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{
                                opacity: 0,
                                transition: { duration: still ? 0 : STILLS_OUT_S, ease: 'easeIn' },
                            }}
                            transition={{ duration: still ? 0 : STILLS_IN_S, ease: 'easeInOut' }}
                        >
                            <StillsBackdrop
                                images={stills}
                                strength={slide.hero ? 0.9 : 0.55}
                                scrim={slide.hero ? 'bottom' : 'side'}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* PhoneReel: on a phone, the deck's reel right under the progress
                bar, beneath the slides, which make room for it (see Slide) or,
                for one that runs it behind, rise over it. Its classes set the
                height Slide keeps for it. */}
                <div className="pointer-events-none absolute inset-x-0 top-0 bottom-[var(--bar)] sm:hidden">
                    <motion.div
                        className="absolute inset-x-0 top-8"
                        initial={false}
                        animate={{ opacity: slide.reel?.length ? 1 : 0 }}
                        transition={{ duration: still ? 0 : 0.6, ease: 'easeInOut' }}
                    >
                        <FilmReel stills={phoneReel} frameClass="h-14" sprocketClass="h-2.5" />
                    </motion.div>
                </div>

                {/* The slides, one coming as the last goes (see SLIDE), ending
                where the bar begins. A slide that settles while it's up (a tap
                landing the rest of it) is put in afresh, settled. */}
                <div className="absolute inset-x-0 top-0 bottom-[var(--bar)]">
                    {/* Not `initial={false}` here: Motion hands that down to
                    everything inside, and the first slide's lines would never
                    play in. Only its own fade is skipped, under the iris. */}
                    <AnimatePresence custom={view.direction}>
                        <motion.div
                            key={slide.id}
                            ref={(element: HTMLDivElement | null) => {
                                if (element) slideElements.current.set(slide.id, element);
                            }}
                            className="absolute inset-0"
                            custom={view.direction}
                            variants={still ? CUT : SLIDE}
                            initial={still || view.direction === 0 ? false : 'enter'}
                            animate="shown"
                            exit="gone"
                            aria-live="polite"
                        >
                            <ArrivalContext.Provider
                                value={reporterFor(arrivals.current, slideNode)}
                            >
                                <SettledContext.Provider value={settled}>
                                    <ReadingContext.Provider value={setReading}>
                                        <PlayingContext.Provider value={playing}>
                                            <React.Fragment key={settled ? 'settled' : 'playing'}>
                                                {slide.node}
                                            </React.Fragment>
                                        </PlayingContext.Provider>
                                    </ReadingContext.Provider>
                                </SettledContext.Provider>
                            </ArrivalContext.Provider>
                        </motion.div>
                    </AnimatePresence>
                </div>

                {/* A first nudge on (see Nudge), above the slides, under the bar. */}
                <div className="pointer-events-none absolute inset-x-0 top-0 bottom-[var(--bar)]">
                    <AnimatePresence>
                        {!autoplay &&
                            lastTouch === 0 &&
                            index < NUDGE_SLIDES &&
                            index < slides.length - 1 &&
                            landsMs !== null && (
                                <Nudge
                                    key={slide.id}
                                    delay={landsMs / 1000 + NUDGE_AFTER_S}
                                    still={still}
                                />
                            )}
                    </AnimatePresence>
                </div>

                <div
                    ref={barRef}
                    className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.25rem)] sm:gap-3 sm:px-6"
                >
                    {faces && faces.length > 0 && (
                        <FaceStack
                            faces={faces}
                            size="h-4 w-4 sm:h-5 sm:w-5"
                            handoff
                            className="!-space-x-1"
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <StoryProgress
                            onSelect={(i) => {
                                touched();
                                go(i);
                            }}
                            count={slides.length}
                            index={index}
                            runMs={
                                autoplay && index < slides.length - 1 && !slide.stop ? holdMs : null
                            }
                            restartKey={lastTouch}
                            paused={held || reading || leaving !== null}
                            fillMs={landsMs}
                            accent={accent}
                        />
                    </div>
                </div>

                <button
                    type="button"
                    onClick={onClose}
                    className="absolute right-2 top-[calc(env(safe-area-inset-top)+1.875rem)] z-20 rounded-full bg-slate-950/60 p-1.5 text-slate-300 backdrop-blur-sm transition-colors hover:bg-slate-950/80 hover:text-slate-50 sm:right-4 sm:top-[calc(env(safe-area-inset-top)+2.25rem)] sm:bg-transparent sm:p-2 sm:backdrop-blur-none"
                    aria-label="Close the retrospective"
                >
                    <XMarkIcon className="h-6 w-6" />
                </button>

                {/* The bar along the bottom: the controls on the left and, when
                there's music, a bay on the right that the player sits in.
                Between them on a wide screen runs the slide's reel of film; on a
                phone, where there's no room between, the year's posters and
                stills drift behind the controls instead. By hand by default;
                the middle control sets the deck going and stops it. */}
                <div
                    data-deck-bar
                    className="absolute inset-x-0 bottom-0 z-10 flex h-[var(--bar)] overflow-hidden border-t border-slate-100/10 bg-slate-950 pb-[env(safe-area-inset-bottom)]"
                >
                    <div className="sm:hidden">
                        <BarArt art={art} />
                    </div>
                    {/* On a wide screen the reel runs the whole bar up to the
                    player's bay, under the controls, which float over its left
                    end on a panel of their own. */}
                    <div
                        className={`absolute inset-y-0 left-0 hidden items-center overflow-hidden pb-[env(safe-area-inset-bottom)] sm:flex ${
                            player ? 'right-[80px]' : 'right-0'
                        }`}
                    >
                        <div className="absolute inset-x-0">
                            <FilmReel
                                stills={barReel}
                                frameClass="h-9"
                                sprocketClass="h-2"
                                className="!shadow-none"
                            />
                        </div>
                    </div>
                    <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-2 px-3 sm:my-auto sm:ml-4 sm:flex-none sm:rounded-xl sm:bg-slate-950/70 sm:px-2 sm:py-1.5 sm:shadow-xl sm:ring-1 sm:ring-slate-100/10 sm:backdrop-blur-md">
                        <div className="flex items-center gap-1 sm:gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    touched();
                                    go(index - 1);
                                }}
                                disabled={index === 0}
                                className={CONTROL}
                                aria-label="Previous slide"
                            >
                                <ChevronLeftIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setAutoplay((on) => !on)}
                                className={CONTROL}
                                aria-label={
                                    autoplay
                                        ? 'Pause on this slide'
                                        : 'Play the slides automatically'
                                }
                                aria-pressed={autoplay}
                            >
                                <span className="relative block h-4 w-4 sm:h-5 sm:w-5">
                                    <AnimatePresence initial={false}>
                                        <motion.span
                                            key={autoplay ? 'pause' : 'play'}
                                            className="absolute inset-0"
                                            {...(still ? {} : SWAP)}
                                        >
                                            {autoplay ? (
                                                <PauseIcon className="h-full w-full" />
                                            ) : (
                                                <PlayIcon className="h-full w-full" />
                                            )}
                                        </motion.span>
                                    </AnimatePresence>
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    touched();
                                    forward();
                                }}
                                disabled={index === slides.length - 1}
                                className={CONTROL}
                                aria-label="Next slide"
                            >
                                <ChevronRightIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                            </button>
                            {music && (
                                <button
                                    type="button"
                                    onClick={music.onToggleOff}
                                    className={CONTROL}
                                    aria-label={
                                        player ? `Turn off ${music.label}` : 'Turn the music on'
                                    }
                                    title={player ? music.label : undefined}
                                    aria-pressed={!player}
                                >
                                    {player ? (
                                        <SpeakerWaveIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                                    ) : (
                                        <SpeakerXMarkIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                                    )}
                                </button>
                            )}
                            {player && music?.blocked ? (
                                <p className="ml-1 whitespace-nowrap text-[11px] leading-tight text-slate-200">
                                    Tap the video
                                    <br />
                                    for sound →
                                </p>
                            ) : (
                                <Counter
                                    index={index}
                                    count={slides.length}
                                    direction={view.direction}
                                    still={still}
                                />
                            )}
                        </div>
                    </div>
                    {/* The reel's room on a wide screen is the rest of the bar. */}
                    <div className="hidden flex-1 sm:block" />
                    {/* The player's bay: the tile is drawn here by the page, fixed,
                    so it survives the deck closing long enough to fade out. */}
                    {player && <div className="w-[72px] shrink-0 sm:w-[80px]" aria-hidden="true" />}
                </div>
            </motion.div>

            {/* What's carried from one slide to the next flies here, over
            everything (see handoff). */}
            <div
                ref={layerRef}
                className="pointer-events-none absolute inset-0 z-30"
                aria-hidden="true"
            />

            <LeaveDialog
                open={leaving !== null}
                onStay={stay}
                onLeave={leave}
                accent={accent}
                still={still}
            />

            <p className="sr-only">
                Slide {index + 1} of {slides.length}. Use the arrow keys to move between slides.
            </p>
        </motion.div>
    );
};

export default Story;
