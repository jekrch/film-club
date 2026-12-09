import React, { useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { give } from '../../../hooks/useSqueeze';
import CircularImage from '../../common/CircularImage';
import { useArrival, useSettled, useStill } from '../slideClock';
import {
    beat,
    columnBuild,
    columnLabel,
    faceHandoff,
    growColumn,
    MONTHS,
    MOTION,
    posterHandoff,
    revealMotion,
    YEAR_SWEEP_S,
} from './format';

interface PosterProps {
    src: string | null | undefined;
    title: string;
    /** A club film's page; omitted for a film with none. */
    to?: string;
    /** No grow on hover, for a poster that moves some other way when pointed at. */
    steady?: boolean;
    /**
     * Whether the deck may carry this poster over from, or on to, the same
     * film's poster on the slide before or after (see `handoff` in Story).
     * Off for a poster that rests at an angle, as in a hand of them.
     */
    handoff?: boolean;
    className?: string;
}

/**
 * Pointed-at art grows a little; such art keeps a layer of its own
 * (`will-change-transform`). Lifted into one only when the grow began and
 * dropped back after, a poster was redrawn at both ends, its image shrunk
 * from several times its size each time, and showed coarse stand-in tiles
 * until that was done: a pixelated flicker in place of a smooth grow.
 */
export const HOVER_GROW = 'transition-transform will-change-transform hover:scale-[1.03]';

/** A one-sheet at 2:3, linking to its film. A film with no poster gets its title on a card. */
export const Poster: React.FC<PosterProps> = ({
    src,
    title,
    to,
    steady = false,
    handoff = true,
    className = 'w-24',
}) => {
    const image =
        src && !src.includes('N/A') ? (
            <img
                src={src}
                alt={title}
                className="aspect-[2/3] w-full rounded-sm object-cover shadow-lg ring-1 ring-slate-100/10"
            />
        ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center rounded-sm bg-slate-800 p-2 text-center font-serif text-sm text-slate-300 ring-1 ring-slate-100/10">
                {title}
            </div>
        );
    return (
        <div
            className={`shrink-0 ${className}`}
            data-handoff={handoff ? posterHandoff(title) : undefined}
        >
            {to ? (
                <Link to={to} className={steady ? 'block' : `block ${HOVER_GROW}`}>
                    {image}
                </Link>
            ) : (
                image
            )}
        </div>
    );
};

interface FilmStripProps {
    stills: string[];
    /** How many frames to show. */
    count?: number;
    className?: string;
}

/**
 * A few of a film's stills in a row, like frames cut from a reel: the strip of
 * dark sprocket margin above and below is what says "film" rather than
 * "thumbnails". Renders nothing for a film with no stills.
 */
export const FilmStrip: React.FC<FilmStripProps> = ({ stills, count = 3, className = '' }) => {
    const frames = stills.filter((url) => url && !url.includes('N/A')).slice(0, count);
    if (!frames.length) return null;
    return (
        <div
            className={`flex gap-1 rounded-sm bg-slate-950/80 px-1 py-2 shadow-lg ring-1 ring-slate-100/10 [background-image:repeating-linear-gradient(90deg,rgba(242,245,248,0.18)_0_4px,transparent_4px_10px)] [background-position:0_2px,0_calc(100%-2px)] [background-repeat:repeat-x] [background-size:100%_3px] ${className}`}
            aria-hidden="true"
        >
            {frames.map((url) => (
                <img
                    key={url}
                    src={url}
                    alt=""
                    loading="lazy"
                    className="aspect-video min-w-0 flex-1 rounded-[1px] object-cover"
                />
            ))}
        </div>
    );
};

interface ScoreLineProps {
    /**
     * Each score with the colour of whoever gave it, and optionally the step
     * it comes in on, so a comparison can be made one mark at a time.
     */
    marks: { label: string; score: number; color: string; emphasis?: boolean; step?: number }[];
    /** The top of the scale. */
    max?: number;
}

/** Room left between two labels side by side, in px. */
const LABEL_GAP = 6;
/** How long the score line takes to draw itself, left to right, in seconds. */
const RULE_S = 0.9;
/** How far each stacked level sits above the one below, in px. */
const LEVEL_RISE = 26;

/**
 * A level for each mark, in the order given, so that no two marks on one
 * level touch: each takes the lowest level with room for it. Centres and
 * widths share a unit; with no widths, only marks at the same spot stack.
 */
const stackMarks = (centres: number[], widths: number[], gap: number): number[] => {
    const taken: { left: number; right: number }[][] = [];
    return centres.map((centre, i) => {
        const half = (widths[i] ?? 0) / 2 + gap / 2;
        const span = { left: centre - half, right: centre + half };
        let level = 0;
        while (taken[level]?.some((t) => span.left <= t.right && t.left <= span.right)) level++;
        (taken[level] = taken[level] ?? []).push(span);
        return level;
    });
};

/**
 * Scores as dots on a line from nothing to nine, each in its giver's colour and
 * named underneath — so a spread reads as a distance, not as a table of
 * numbers. Marks close enough for their names to collide stack, earlier marks
 * staying on the line. The line draws itself from nothing to nine just ahead
 * of the first mark, each number coming up as it passes.
 */
export const ScoreLine: React.FC<ScoreLineProps> = ({ marks, max = 9 }) => {
    const settled = useSettled();
    const still = useStill();
    const firstStep = Math.min(...marks.map((m) => m.step ?? 0));
    const drawAt = Math.max(0, beat(firstStep) - RULE_S * 0.8);
    const frame = useRef<HTMLDivElement>(null);
    const columns = useRef<(HTMLDivElement | null)[]>([]);
    // The line's width and each mark's, once laid out. Until then (first
    // paint, jsdom) only marks on the same score stack.
    const [measured, setMeasured] = useState<{ width: number; widths: number[] } | null>(null);

    // Callers pass a fresh array each render; what matters is what's on it.
    const shape = marks.map((m) => `${m.label}:${m.score}`).join('|');
    useLayoutEffect(() => {
        const line = frame.current;
        if (!line) return;
        // offsetWidth, not the bounding box: a slide's reveal scales it.
        const measure = () => {
            const next = {
                width: line.offsetWidth,
                widths: columns.current.map((c) => c?.offsetWidth ?? 0),
            };
            setMeasured((prev) =>
                prev &&
                prev.width === next.width &&
                prev.widths.length === next.widths.length &&
                prev.widths.every((w, i) => w === next.widths[i])
                    ? prev
                    : next
            );
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(line);
        return () => observer.disconnect();
    }, [shape]);

    const fractions = marks.map((mark) => Math.min(max, Math.max(0, mark.score)) / max);
    const levels = measured?.width
        ? stackMarks(
              fractions.map((f) => f * measured.width),
              measured.widths,
              LABEL_GAP
          )
        : stackMarks(fractions, [], 0);
    const top = Math.max(0, ...levels);

    return (
        <div
            ref={frame}
            className="relative mb-16 h-px"
            style={{ marginTop: 40 + top * LEVEL_RISE }}
        >
            <motion.span
                aria-hidden="true"
                className="absolute inset-0 origin-left bg-slate-100/25"
                initial={still ? false : { transform: 'scaleX(0)' }}
                animate={{ transform: 'scaleX(1)' }}
                transition={{ duration: RULE_S, delay: drawAt, ease: MOTION.settle.ease }}
            />
            {Array.from({ length: max + 1 }, (_, n) => (
                <motion.span
                    key={n}
                    className="absolute top-2 -translate-x-1/2 font-serif text-xs text-slate-500"
                    style={{ left: `${(n / max) * 100}%` }}
                    initial={still ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.35, delay: drawAt + (n / max) * RULE_S * 0.75 }}
                >
                    {n}
                </motion.span>
            ))}
            {marks.map((mark, i) => (
                <motion.div
                    key={mark.label}
                    {...(mark.step !== undefined ? revealMotion(mark.step, settled) : {})}
                    ref={(el) => {
                        columns.current[i] = el;
                    }}
                    className="absolute flex -translate-x-1/2 flex-col items-center"
                    style={{
                        left: `${fractions[i] * 100}%`,
                        bottom: `${-7 + levels[i] * LEVEL_RISE}px`,
                    }}
                >
                    <span
                        className="whitespace-nowrap text-[11px] font-semibold leading-none"
                        style={{ color: mark.color }}
                    >
                        {mark.label}
                    </span>
                    <span
                        className={`mt-1 block rounded-full ring-2 ring-page ${
                            mark.emphasis ? 'h-4 w-4' : 'h-3.5 w-3.5'
                        }`}
                        style={{ backgroundColor: mark.color }}
                    />
                </motion.div>
            ))}
        </div>
    );
};

interface PullQuoteProps {
    text: string;
    member: string;
    memberColor: string;
    title: string;
}

/** A review set large, with who wrote it and what about. */
export const PullQuote: React.FC<PullQuoteProps> = ({ text, member, memberColor, title }) => (
    <figure>
        <blockquote className="font-serif text-2xl leading-snug text-slate-50 sm:text-4xl">
            <span className="mr-1 text-5xl leading-none text-slate-500">“</span>
            {text}
        </blockquote>
        <figcaption className="mt-5 text-sm text-slate-400 sm:text-base">
            <span className="font-semibold" style={{ color: memberColor }}>
                {member}
            </span>
            , on <span className="font-serif italic text-slate-300">{title}</span>
        </figcaption>
    </figure>
);

/** A face, or the person's initial on a disc when TMDb has none. */
export const Headshot: React.FC<{
    src: string | null;
    name: string;
    accent: string;
    size: string;
}> = ({ src, name, accent, size }) =>
    src ? (
        <img
            src={src}
            alt={name}
            className={`${size} shrink-0 rounded-full object-cover`}
            style={{ boxShadow: `0 0 0 2px ${accent}` }}
        />
    ) : (
        <span
            className={`${size} flex shrink-0 items-center justify-center rounded-full bg-slate-800 font-serif text-2xl text-slate-300`}
            style={{ boxShadow: `0 0 0 2px ${accent}` }}
            aria-hidden="true"
        >
            {name.charAt(0)}
        </span>
    );

/** A member's photo in a ring of their colour. */
export const MemberFace: React.FC<{
    name: string;
    color?: string;
    /** The photo's size; the ring sits outside it. */
    size: string;
    /** Whether the deck may carry this face to or from the same face elsewhere (see {@link faceHandoff}). */
    handoff?: boolean;
    className?: string;
}> = ({ name, color, size, handoff = false, className = '' }) => (
    <span
        className={`block shrink-0 rounded-full p-0.5 ${className}`}
        style={color ? { boxShadow: `0 0 0 2px ${color}` } : undefined}
        title={name}
        data-handoff={handoff ? faceHandoff(name) : undefined}
    >
        <CircularImage alt={name} size={size} className="!border-0" />
    </span>
);

/** Several members' faces, overlapping, in the order given. */
export const FaceStack: React.FC<{
    faces: { name: string; color?: string }[];
    size: string;
    /** Faces the deck may carry to and from the slides (see {@link MemberFace}). */
    handoff?: boolean;
    className?: string;
}> = ({ faces, size, handoff = false, className = '' }) => (
    <span className={`flex -space-x-2 ${className}`}>
        {faces.map((face) => (
            <MemberFace
                key={face.name}
                name={face.name}
                color={face.color}
                size={size}
                handoff={handoff}
                className="bg-page"
            />
        ))}
    </span>
);

/**
 * A figure in each year, a column a year, with one year in the accent. Each
 * column's height is its `scale`d value, 0 to 1; its label is `format`ted.
 * Given `onSelect`, each column is a button that opens its year's films, and the open
 * one, `selected`, is marked under its label.
 *
 * The chart builds to its point: the other years rise quickly, one after
 * another, each figure appearing as its column lands; then, after a pause,
 * this year's rises on its own, its figure appearing as it lands, and
 * settles just past its mark and back. From `delay`, in seconds.
 */
export const YearColumns: React.FC<{
    label: string;
    columns: { year: number; value: number }[];
    year: number;
    format: (value: number) => string;
    scale: (value: number) => number;
    accent: string;
    delay: number;
    /** Taller columns, for a slide where the chart is the point. */
    tall?: boolean;
    selected?: number | null;
    onSelect?: (year: number) => void;
}> = ({ label, columns, year, format, scale, accent, delay, tall = false, selected, onSelect }) => {
    const still = useStill();
    const summary = columns.map((c) => `${c.year}: ${format(c.value)}`).join(', ');
    const height = tall ? give('6rem', '3rem') : give('3rem', '1.5rem');
    const lead = columns.findIndex((c) => c.year === year);
    const build = columnBuild(columns.length, lead < 0 ? null : lead, delay);
    useArrival(build.end);

    return (
        <div
            role={onSelect ? 'group' : 'img'}
            aria-label={onSelect ? label : `${label} — ${summary}`}
        >
            <p className="font-sans text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
            <div className="mt-2 flex items-end gap-2 sm:gap-3">
                {columns.map((c, i) => {
                    const isNow = c.year === year;
                    const isOpen = c.year === selected;
                    const timing = build.columns[i];
                    const inner = (
                        <>
                            <motion.span
                                className="font-serif text-xs text-slate-500 tabular-nums sm:text-sm"
                                style={isNow ? { color: accent } : undefined}
                                {...columnLabel(timing, still)}
                            >
                                {format(c.value)}
                            </motion.span>
                            <motion.div
                                className={`mt-1 w-full rounded-t-[2px] transition-colors ${
                                    isNow
                                        ? ''
                                        : isOpen
                                          ? 'bg-slate-300/70'
                                          : `bg-slate-500/40 ${onSelect ? 'group-hover/col:bg-slate-400/60' : ''}`
                                }`}
                                style={{
                                    height: `max(2px, calc(${Math.max(0, Math.min(1, scale(c.value)))} * ${height}))`,
                                    transformOrigin: '50% 100%',
                                    ...(isNow ? { backgroundColor: accent } : {}),
                                }}
                                {...growColumn(timing, still)}
                            />
                            <span
                                className={`mt-1 text-[10px] tabular-nums sm:text-xs ${
                                    isOpen
                                        ? 'text-slate-200 underline underline-offset-4'
                                        : 'text-slate-500'
                                }`}
                                style={isNow ? { color: accent } : undefined}
                            >
                                ’{String(c.year).slice(2)}
                            </span>
                        </>
                    );
                    const column = 'flex w-7 flex-col items-center sm:w-8';
                    return onSelect ? (
                        <button
                            key={c.year}
                            type="button"
                            onClick={() => onSelect(c.year)}
                            aria-pressed={isOpen}
                            aria-label={`${c.year}: ${format(c.value)}`}
                            className={`group/col ${column} cursor-pointer rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-100/60`}
                        >
                            {inner}
                        </button>
                    ) : (
                        <div key={c.year} className={column}>
                            {inner}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

/**
 * A month's letter on a calendar, which lights as the year plays past it and
 * dims again: a lit copy laid over it, faded up and down, so the letter keeps
 * whatever colour it's given.
 */
export const MonthLetter: React.FC<{
    month: number;
    start: number;
    className?: string;
    style?: React.CSSProperties;
}> = ({ month, start, className = '', style }) => {
    const still = useStill();
    const letter = MONTHS[month][0];
    return (
        <span className={`relative ${className}`} style={style}>
            {letter}
            {!still && (
                <motion.span
                    aria-hidden="true"
                    className="absolute inset-0 text-slate-50"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 1, 0] }}
                    transition={{
                        ...MOTION.whisper,
                        delay: start + ((month + 0.5) / 12) * YEAR_SWEEP_S - 0.25,
                    }}
                >
                    {letter}
                </motion.span>
            )}
        </span>
    );
};

/** How long the light takes to cross a poster, in seconds. */
export const SHEEN_S = 1.1;

/**
 * A light catching a glossy one-sheet: one soft diagonal band crossing it
 * once, at `at` seconds from the slide's start. It lies over whatever its
 * parent (positioned) is, clipped to it. Not on a settled slide, nor for
 * reduced motion.
 */
export const Sheen: React.FC<{ at: number; className?: string }> = ({ at, className = '' }) => {
    const still = useStill();
    useArrival(still ? 0 : at + SHEEN_S);
    if (still) return null;
    return (
        <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
        >
            <motion.div
                className="absolute inset-0"
                style={{
                    background:
                        'linear-gradient(115deg, transparent 35%, rgba(255,255,255,0.05) 43%, rgba(255,255,255,0.2) 50%, rgba(255,255,255,0.05) 57%, transparent 65%)',
                }}
                initial={{ transform: 'translateX(-100%)' }}
                animate={{ transform: 'translateX(100%)' }}
                transition={{ duration: SHEEN_S, delay: at, ease: 'easeInOut' }}
            />
        </div>
    );
};
