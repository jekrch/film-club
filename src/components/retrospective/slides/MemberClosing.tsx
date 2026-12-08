import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownTrayIcon, ArrowPathIcon, ArrowUpOnSquareIcon } from '@heroicons/react/24/solid';
import type { Film } from '../../../types/film';
import { DEFAULT_MEMBER_IMAGE, type TeamMember } from '../../../types/team';
import type { MemberRetrospective } from '../../../utils/retrospectiveUtils';
import { prefersReducedMotion } from '../../../utils/motion';
import CircularImage from '../../common/CircularImage';
import Slide, { Reveal } from '../Slide';
import TeamPhoto from '../TeamPhoto';
import { useTeamName } from '../teamNames';
import { SettledContext, useArrival, useStill } from '../slideClock';
import {
    canvasUrl,
    TWIN_FACE,
    characterNameScale,
    deliverPoster,
    focusCrop,
    focusFor,
    type ArtFocus,
    measureCharacterName,
    measureTeamName,
    renderPoster,
    rosterColumns,
    sharesFiles,
    shelfPicks,
    type PosterContent,
    type PosterFace,
    type RenderedPoster,
    type ShelfFilm,
} from '../posterImage';
import {
    ageShelfLabel,
    TWIN_FADE,
    twinLead,
    twinPortrait,
    FACE_LABELS,
    formatScore,
    MOTION,
    posterFigures,
    posterFilename,
    riseInto,
    rosterStrips,
    stepAt,
    type PosterFaceKind,
} from './format';

interface MemberClosingProps {
    year: number;
    member: TeamMember;
    closing: MemberRetrospective['closing'];
    accent: string;
    /**
     * Stills for each face's key art, best first: the one-sheet's the
     * favourite's, then the year's; the others' their own film's first.
     */
    keyArt: Record<PosterFaceKind, string[]>;
    /** The films they picked for the club this year, for the poster's shelf. */
    picks: Film[] | null;
    /** Their film age, character and fantasy team, each a face of its own when there is one. */
    persona: MemberRetrospective['persona'];
    /** Stills for the reel across the top. */
    reel?: string[];
}

/**
 * The card's width, as `--card-w`: as large as the room allows at 2:3, leaving
 * just enough height for what's around it: the slide's padding, a margin
 * above, and the save button. On a phone the card rises over the reel with the
 * button under it; wider, the reel is in the bottom bar; on a wide screen the
 * button moves beside it, and the card takes nearly the whole height.
 */
const CARD_WIDTH =
    '[--card-w:min(100%,calc((100dvh_-_var(--bar,0px)_-_env(safe-area-inset-top)_-_8.25rem)*2/3))] ' +
    'sm:[--card-w:min(100%,32rem,calc((100dvh_-_var(--bar,0px)_-_env(safe-area-inset-top)_-_8.75rem)*2/3))] ' +
    'lg:[--card-w:min(36rem,calc((100dvh_-_var(--bar,0px)_-_env(safe-area-inset-top)_-_5.5rem)*2/3))]';

/** A one-sheet on the card's shelf, sized to match the saved image's (130 of 1080). */
/** A score in their colour, on the corner of a one-sheet on the shelf. */
const ScoreBadge: React.FC<{ score: string; accent: string }> = ({ score, accent }) => (
    <span
        className="absolute -bottom-[0.75cqw] -right-[0.75cqw] flex h-[6.3cqw] w-[6.3cqw] items-center justify-center rounded-full font-sans text-[2.9cqw] font-bold text-slate-950 ring-[0.4cqw] ring-slate-950"
        style={{ backgroundColor: accent }}
        aria-label={`scored ${score}`}
    >
        {score}
    </span>
);

const ShelfPoster: React.FC<{ film: ShelfFilm; children?: React.ReactNode }> = ({
    film,
    children,
}) => {
    // Loaded as the saved image will load it, so that's already cached when
    // it's drawn; then plainly, should that fail; then the title on a card.
    const [attempt, setAttempt] = useState(0);
    const poster = film.poster && !film.poster.includes('N/A') ? film.poster : null;
    const src = !poster || attempt > 1 ? null : attempt === 0 ? canvasUrl(poster) : poster;
    return (
        <div className="relative w-[12cqw] shrink-0" title={film.title}>
            {src ? (
                <img
                    key={src}
                    src={src}
                    alt={film.title}
                    crossOrigin={attempt === 0 ? 'anonymous' : undefined}
                    onError={() => setAttempt((n) => n + 1)}
                    className="aspect-[2/3] w-full object-cover shadow-lg ring-1 ring-slate-100/10"
                />
            ) : (
                <div className="flex aspect-[2/3] w-full items-center justify-center bg-slate-800 p-[1cqw] font-serif text-[1.9cqw] leading-tight text-slate-300 ring-1 ring-slate-100/10">
                    {film.title}
                </div>
            )}
            {children}
        </div>
    );
};

/**
 * How far the shade's solid foot runs past the key art's box. The art is a
 * scaling compositor layer clipped at a fractional pixel, and it and the shade
 * round that edge differently; without the overlap a sliver of the still shows
 * under the shade there and flickers as the art moves.
 */
const SHADE_BLEED = '4px';

/** The key art's top darkened for the line over it, and its foot faded into the card. */
const ART_SHADE = `linear-gradient(to bottom, rgba(3,6,20,0.8) 0%, rgba(3,6,20,0) 24%, rgba(3,6,20,0) 48%, rgba(3,6,20,0.85) 82%, #030614 calc(100% - ${SHADE_BLEED}))`;

type SaveState = 'idle' | 'working' | 'failed';

/**
 * The order the one-sheet is printed in, in seconds from the slide's start: the
 * key art, the face over it, the name and the year, the shelf a poster at a
 * time, the billing up from the foot; then a light across the finished sheet,
 * the way to keep it, and one pulse to say so.
 */
const PRINT = {
    masthead: 0.45,
    art: 0.5,
    face: 1.4,
    name: 2.1,
    year: 2.3,
    shelf: 2.9,
    nextPoster: 0.12,
    billing: 3.8,
    sheen: 4.7,
    save: 4.7,
    pulse: 5.6,
} as const;

/** How long the light takes to cross the sheet, in seconds. */
const SHEEN_S = 1.1;
/** How long the save button's pulse lasts. */
const PULSE_S = 0.9;

/** One impression on the sheet: it comes up at `at`, rising `rise` px, or from a touch large. */
const Print: React.FC<{
    at: number;
    motionAs?: keyof typeof MOTION;
    rise?: number;
    /** Resolving onto the sheet from this much larger, rather than rising. */
    from?: number;
    className?: string;
    children?: React.ReactNode;
}> = ({ at, motionAs = 'land', rise = 0, from, className, children }) => {
    const still = useStill();
    const timing = MOTION[motionAs];
    useArrival(at + timing.duration);
    const entrance =
        from && !still
            ? {
                  initial: { opacity: 0, transform: `scale(${from})` },
                  animate: {
                      opacity: 1,
                      transform: 'scale(1)',
                      transitionEnd: { transform: 'none' },
                  },
              }
            : riseInto(rise, still);
    return (
        <motion.div className={className} {...entrance} transition={{ ...timing, delay: at }}>
            {children}
        </motion.div>
    );
};

/** A light catching the finished sheet: one soft diagonal band, crossing once. */
const Sheen: React.FC<{ at: number }> = ({ at }) => {
    const still = useStill();
    useArrival(still ? 0 : at + SHEEN_S);
    if (still) return null;
    return (
        <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
                background:
                    'linear-gradient(115deg, transparent 35%, rgba(255,255,255,0.05) 43%, rgba(255,255,255,0.2) 50%, rgba(255,255,255,0.05) 57%, transparent 65%)',
            }}
            initial={{ transform: 'translateX(-100%)' }}
            animate={{ transform: 'translateX(100%)' }}
            transition={{ duration: SHEEN_S, delay: at, ease: 'easeInOut' }}
        />
    );
};

/** One gentle swell of its child, with a ring going out from it, at `at`. */
const Pulse: React.FC<{ at: number; accent: string; children: React.ReactNode }> = ({
    at,
    accent,
    children,
}) => {
    const still = useStill();
    useArrival(still ? 0 : at + PULSE_S);
    return (
        <div className="relative">
            {!still && (
                <motion.span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full border"
                    style={{ borderColor: accent }}
                    initial={{ opacity: 0, transform: 'scale(1)' }}
                    animate={{ opacity: [0, 0.9, 0], transform: 'scale(2.2)' }}
                    transition={{ duration: PULSE_S, delay: at, ease: 'easeOut' }}
                />
            )}
            <motion.div
                initial={false}
                animate={{ scale: still ? 1 : [1, 1.15, 1] }}
                transition={{ duration: still ? 0 : PULSE_S * 0.7, delay: still ? 0 : at }}
            >
                {children}
            </motion.div>
        </div>
    );
};

/** How far a press must move sideways across the card to turn it to another face. */
const FACE_SWIPE_PX = 40;
/** When a face's middle starts printing, once it's switched to. */
const FACE_PRINT_AT = 0.15;
/** How long a face's key art takes to dissolve over the last's. */
const FACE_DISSOLVE_S = 0.8;
/** How long a key art gets to load before the face counts as ready to draw. */
const ART_WAIT_MS = 4000;

/** The foot of the masthead's band, as a fraction of the art's height. */
const MASTHEAD_FOOT = 0.12;

/** A still filling the art's box from its middle. */
const COVER: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover' };

/**
 * A face's key art, with its slow push in. Each still is loaded as the saved
 * image will load it, so it's cached by the time that's drawn; should that
 * fail, plainly; then the next still. `onReady` once one is in, or the stills
 * have run out, or it has had long enough.
 */
const KeyArt: React.FC<{
    stills: string[];
    focus?: ArtFocus;
    onReady: () => void;
}> = ({ stills, focus, onReady }) => {
    const still = prefersReducedMotion();
    const [attempt, setAttempt] = useState(0);
    /** Where a still with a focus is placed in the box, once it's loaded and measured. */
    const [placed, setPlaced] = useState<React.CSSProperties | null>(null);
    const art = stills[Math.floor(attempt / 2)];
    const plain = attempt % 2 === 1;
    const ready = useRef(onReady);
    ready.current = onReady;
    useEffect(() => {
        if (!art) {
            ready.current();
            return;
        }
        const timer = window.setTimeout(() => ready.current(), ART_WAIT_MS);
        return () => window.clearTimeout(timer);
    }, [art]);
    if (!art) return null;
    const src = plain ? art : canvasUrl(art);
    const point = focusFor(art, focus);
    /**
     * Places a still with a focus so the face sits halfway between the
     * masthead and the member's own face (see {@link focusCrop}), in
     * percentages of the box, which hold as the card scales.
     */
    const place = (img: HTMLImageElement) => {
        const box = img.parentElement;
        const card = img.closest('[data-card]');
        const avatar = card?.querySelector<HTMLElement>('[data-card-avatar]');
        if (!point || !box || !avatar || !img.naturalWidth) {
            setPlaced(COVER);
            return;
        }
        const boxRect = box.getBoundingClientRect();
        const ring = avatar.getBoundingClientRect();
        // By its centre and laid-out size, so its print-in scale doesn't count.
        const scale = boxRect.height / box.offsetHeight;
        const avatarTop = ring.top + ring.height / 2 - (avatar.offsetHeight / 2) * scale;
        const top = (avatarTop - boxRect.top) / boxRect.height;
        const { sx, sy, sw, sh } = focusCrop(
            img.naturalWidth,
            img.naturalHeight,
            box.offsetWidth,
            box.offsetHeight,
            point,
            { x: 0.5, y: (MASTHEAD_FOOT + top) / 2 }
        );
        setPlaced({
            position: 'absolute',
            maxWidth: 'none',
            width: `${(img.naturalWidth / sw) * 100}%`,
            height: `${(img.naturalHeight / sh) * 100}%`,
            left: `${(-sx / sw) * 100}%`,
            top: `${(-sy / sh) * 100}%`,
            // The push in closes on the face, not the middle of the frame.
            transformOrigin: `${point.x * 100}% ${point.y * 100}%`,
        });
    };
    return (
        <motion.img
            key={src}
            src={src}
            alt=""
            crossOrigin={plain ? undefined : 'anonymous'}
            // Held back until it's placed, so it doesn't jump from the middle to the face.
            style={placed ?? (point ? { ...COVER, visibility: 'hidden' } : COVER)}
            initial={still ? false : { transform: 'scale(1.04)' }}
            animate={still ? undefined : { transform: 'scale(1.14)' }}
            transition={{ duration: 22, ease: 'linear', repeat: Infinity, repeatType: 'reverse' }}
            onLoad={(e) => {
                place(e.currentTarget);
                ready.current();
            }}
            onError={() => {
                setPlaced(null);
                setAttempt((n) => n + 1);
            }}
        />
    );
};

/** The one-sheet's middle: the favourite and their picks on a shelf, over the figures. */
const SheetBody: React.FC<{
    face: Extract<PosterFace, { kind: 'sheet' }>;
    favouriteScore: number | null;
    accent: string;
    from: number;
}> = ({ face, favouriteScore, accent, from }) => {
    const shelf = shelfPicks(face.picks);
    const { favourite } = face;
    /** When the `i`th of their picks goes onto the shelf, after the favourite. */
    const shelfAt = (i: number): number => from + (i + (favourite ? 1 : 0)) * PRINT.nextPoster;
    return (
        <>
            {(favourite || shelf.shown.length > 0) && (
                <div className="mt-[3.5cqw] flex items-end justify-center gap-[5.2cqw]">
                    {favourite && (
                        <Print at={from} rise={12} className="flex flex-col items-center">
                            <ShelfLabel>Favourite</ShelfLabel>
                            <ShelfPoster film={favourite}>
                                <ScoreBadge
                                    score={
                                        favouriteScore === null
                                            ? favourite.score
                                            : formatScore(favouriteScore)
                                    }
                                    accent={accent}
                                />
                            </ShelfPoster>
                        </Print>
                    )}
                    {favourite && shelf.shown.length > 0 && (
                        <Print at={shelfAt(0)} motionAs="whisper" className="self-end">
                            <span
                                className="block h-[18cqw] w-px bg-slate-100/15"
                                aria-hidden="true"
                            />
                        </Print>
                    )}
                    {shelf.shown.length > 0 && (
                        <div className="flex flex-col items-center">
                            <Print at={shelfAt(0)} motionAs="whisper">
                                <ShelfLabel>Picks</ShelfLabel>
                            </Print>
                            <div className="flex gap-[1.5cqw]">
                                {shelf.shown.map((film, i) => (
                                    <Print key={`${film.title}-${i}`} at={shelfAt(i)} rise={12}>
                                        <ShelfPoster film={film} />
                                    </Print>
                                ))}
                                {shelf.more > 0 && (
                                    <Print at={shelfAt(shelf.shown.length)} rise={12}>
                                        <div className="flex aspect-[2/3] w-[12cqw] items-center justify-center bg-slate-100/5 font-sans text-[4.8cqw] font-light text-slate-300">
                                            +{shelf.more}
                                        </div>
                                    </Print>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}
            <Print at={from + (PRINT.billing - PRINT.shelf)} rise={36}>
                <dl className="mt-[4.5cqw] flex justify-center divide-x divide-slate-100/15">
                    {face.figures.map((figure) => (
                        <div
                            key={figure.label}
                            className="flex w-[24cqw] flex-col-reverse items-center"
                        >
                            <dt className="mt-[0.8cqw] font-sans text-[2cqw] font-semibold uppercase tracking-[0.25em] text-slate-400">
                                {figure.label}
                            </dt>
                            <dd className="font-sans text-[7.4cqw] font-light leading-none tabular-nums text-slate-50">
                                {figure.value}
                            </dd>
                        </div>
                    ))}
                </dl>
            </Print>
        </>
    );
};

/**
 * Where the twin's face sits on the card, as `TWIN_FACE` places it on the
 * saved image: by the card's width, as everything on it is sized.
 */
const cqw = (px: number) => `${(px / 10.8).toFixed(2)}cqw`;
const TWIN_FACE_BOX: React.CSSProperties = {
    width: cqw(TWIN_FACE.width),
    height: cqw(TWIN_FACE.height),
    right: cqw(TWIN_FACE.right),
    bottom: cqw(TWIN_FACE.bottom),
    opacity: TWIN_FACE.alpha,
    maskImage: TWIN_FADE,
    WebkitMaskImage: TWIN_FADE,
};

/**
 * The film age's middle: the age in their colour, the year beside it, the
 * actor their age, a shelf of their highest scores.
 */
const AgeBody: React.FC<{
    face: Extract<PosterFace, { kind: 'age' }>;
    accent: string;
    from: number;
}> = ({ face, accent, from }) => (
    <>
        <Print at={from} rise={14} className="mt-[3cqw]">
            <div className="flex items-end justify-center gap-[3.7cqw]">
                <span
                    className="font-sans text-[20cqw] font-light leading-[0.78] tabular-nums"
                    style={{ color: accent }}
                >
                    {face.age}
                </span>
                <div className="text-left">
                    <p className="font-sans text-[2cqw] font-semibold uppercase tracking-[0.25em] text-slate-400">
                        Film age
                    </p>
                    <p className="mt-[1.2cqw] font-serif text-[4cqw] leading-[1.35] text-slate-300">
                        came of age in
                        <br />
                        <span className="text-slate-50">{face.peakYear}</span>
                    </p>
                </div>
            </div>
        </Print>
        {face.twin && (
            <Print at={from + 0.3} motionAs="whisper">
                <p className="mt-[4.2cqw] font-serif text-[3.5cqw] text-slate-300">
                    {face.twin.lead} <span className="text-slate-50">{face.twin.name}</span>
                </p>
            </Print>
        )}
        {face.shelf.length > 0 && (
            <>
                <div
                    className={`${face.twin ? 'mt-[3.6cqw]' : 'mt-[5cqw]'} flex justify-center gap-[1.5cqw]`}
                >
                    {face.shelf.map((film, i) => (
                        <Print
                            key={`${film.title}-${i}`}
                            at={from + 0.5 + i * PRINT.nextPoster}
                            rise={12}
                        >
                            <ShelfPoster film={film}>
                                <ScoreBadge score={film.score} accent={accent} />
                            </ShelfPoster>
                        </Print>
                    ))}
                </div>
                <Print at={from + 0.9} motionAs="whisper">
                    <p className="mt-[2.4cqw] font-sans text-[2cqw] font-semibold uppercase tracking-[0.25em] text-slate-400">
                        {face.shelfLabel}
                    </p>
                </Print>
            </>
        )}
    </>
);

/** Characters past which a quote on the card steps down a size. */
const LONG_QUOTE = 110;

/**
 * The character's middle: their name as a title card, the film and who
 * played them, then a line of theirs from the film, in quotes.
 */
const CharacterBody: React.FC<{
    face: Extract<PosterFace, { kind: 'character' }>;
    from: number;
}> = ({ face, from }) => {
    // Sized as the saved image sizes it: shrunk to fit, then wrapped, never cut.
    const scale = useMemo(() => characterNameScale(face.name, measureCharacterName), [face.name]);
    return (
        <div className="flex w-full flex-col items-center">
            <Print at={from} motionAs="whisper" className="mt-[3cqw]">
                <ShelfLabel>Character</ShelfLabel>
            </Print>
            <Print at={from + 0.1} rise={14} className="w-full">
                <p
                    className="mx-auto max-w-[81.5cqw] text-balance font-serif leading-[1.05] text-slate-50"
                    style={{ fontSize: `${(13.9 * scale).toFixed(2)}cqw` }}
                >
                    {face.name}
                </p>
            </Print>
            <Print at={from + 0.45} motionAs="whisper" className="w-full">
                <p className="mt-[1.4cqw] truncate font-sans text-[3cqw] text-slate-300">
                    in <span className="italic">{face.film}</span>
                    {face.released ? ` (${face.released.slice(0, 4)})` : ''}
                    {face.actor ? ` · ${face.actor}` : ''}
                </p>
            </Print>
            {face.quote && (
                <Print at={from + 0.8} rise={10}>
                    {/* A quote that would run past three lines steps down a size and gets a fourth. */}
                    <p
                        className={`mt-[3.4cqw] max-w-[80cqw] text-balance font-serif italic leading-snug text-slate-100 ${
                            face.quote.length > LONG_QUOTE
                                ? 'line-clamp-4 text-[3.3cqw]'
                                : 'line-clamp-3 text-[3.9cqw]'
                        }`}
                    >
                        “{face.quote}”
                    </p>
                </Print>
            )}
        </div>
    );
};

/**
 * The team's middle: what it is, its name as a title card, when it was
 * founded and how many it's drafted, then the roster, each pick's number in
 * their colour, in one column or two, and who coaches them (see `teamBody`,
 * which draws the same).
 */
const TeamBody: React.FC<{
    face: Extract<PosterFace, { kind: 'team' }>;
    accent: string;
    from: number;
}> = ({ face, accent, from }) => {
    const scale = useMemo(() => characterNameScale(face.team, measureTeamName), [face.team]);
    const columns = rosterColumns(face.picks.length);
    const rows = Math.ceil(face.picks.length / columns);
    return (
        <div className="flex w-full flex-col items-center">
            <Print at={from} motionAs="whisper" className="mt-[3cqw]">
                <ShelfLabel>Fantasy team</ShelfLabel>
            </Print>
            <Print at={from + 0.1} rise={14} className="w-full">
                <p
                    className="mx-auto max-w-[81.5cqw] text-balance font-serif leading-[1.05] text-slate-50"
                    style={{ fontSize: `${(11.1 * scale).toFixed(2)}cqw` }}
                >
                    {face.team}
                </p>
            </Print>
            <Print at={from + 0.45} motionAs="whisper">
                <p className="mt-[2cqw] font-sans text-[2cqw] font-semibold uppercase tracking-[0.25em] text-slate-400">
                    Est. {face.since} · {face.picks.length} drafted
                </p>
            </Print>
            <Print at={from + 0.8} rise={10}>
                <ol
                    className={`mt-[3cqw] grid grid-flow-col gap-x-[1.9cqw] gap-y-[1.1cqw] text-left ${
                        columns === 2 ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                    style={{ gridTemplateRows: `repeat(${rows}, auto)` }}
                >
                    {face.picks.map((pick) => (
                        <li
                            key={`${pick.number}-${pick.name}`}
                            className="flex w-[37cqw] items-baseline"
                            style={columns === 1 ? { justifyContent: 'center' } : undefined}
                        >
                            <span
                                className="w-[7.6cqw] shrink-0 font-sans text-[2.8cqw] font-medium tabular-nums"
                                style={{ color: accent }}
                            >
                                #{pick.number}
                            </span>
                            <span className="truncate font-serif text-[3.15cqw] text-slate-100">
                                {pick.name}
                            </span>
                        </li>
                    ))}
                </ol>
            </Print>
            {face.coach && (
                <Print at={from + 1.1} motionAs="whisper">
                    <p className="mt-[3cqw] font-serif text-[3.5cqw] text-slate-300">
                        Coached by <span className="text-slate-50">{face.coach.name}</span>
                    </p>
                </Print>
            )}
        </div>
    );
};

/**
 * The year as a one-sheet, printed as the reader watches (see {@link PRINT}):
 * the favourite's still for key art, their face where it fades, their name
 * and the year in their colour, a shelf of the favourite (with its score) and
 * the films they picked, the figures, and a line of billing along the foot.
 * Beside or under it, a button to keep it: the same poster drawn as a
 * story-sized image. The sendoff after it holds the way on to the club's
 * report and everyone else's.
 *
 * The card has other faces where there's something to put on them, their
 * film age and their character, each with its own key art and middle in the
 * same frame. Pills by the button switch between them, as does a swipe across
 * the card, without moving the deck; a face prints the first time it's shown
 * and is simply there after that, and the button keeps whichever is showing.
 *
 * Every member has a poster: one with no club scores has no favourite or
 * average, and the art falls back to the year's stills.
 */
const MemberClosing: React.FC<MemberClosingProps> = ({
    year,
    member,
    closing,
    accent,
    keyArt,
    picks,
    persona,
    reel,
}) => {
    const favourite = closing.favourite;
    const { age, character, roster } = persona;
    // A name saved on the roster slide this visit, ahead of the site's rebuild.
    const { team } = useTeamName(member.name, roster ?? { team: '', generated: '', custom: false });

    const contents = useMemo(() => {
        const frame = {
            year,
            name: member.name,
            avatar: member.image?.trim() || DEFAULT_MEMBER_IMAGE,
            accent,
        };
        const shelfFilm = (film: { title: string; poster?: string | null }): ShelfFilm => ({
            title: film.title,
            poster: film.poster ?? null,
        });
        const faces: Partial<Record<PosterFaceKind, PosterContent>> = {
            sheet: {
                ...frame,
                keyArt: keyArt.sheet,
                face: {
                    kind: 'sheet',
                    favourite: favourite
                        ? { ...shelfFilm(favourite.film), score: formatScore(favourite.score) }
                        : null,
                    picks: (picks ?? []).map(shelfFilm),
                    figures: posterFigures(closing),
                },
            },
        };
        if (age) {
            faces.age = {
                ...frame,
                keyArt: keyArt.age,
                face: {
                    kind: 'age',
                    age: age.age,
                    peakYear: age.peakYear,
                    twin: age.twin
                        ? {
                              name: age.twin.name,
                              lead: twinLead(age.twin.age, age.age),
                              face: twinPortrait(age.twin),
                          }
                        : null,
                    shelfLabel: ageShelfLabel(age.through),
                    shelf: age.shelf.map(({ film, score }) => ({
                        ...shelfFilm(film),
                        score: formatScore(score),
                    })),
                },
            };
        }
        if (character) {
            faces.character = {
                ...frame,
                keyArt: keyArt.character,
                artFocus:
                    character.still && character.focus
                        ? { still: character.still, ...character.focus }
                        : undefined,
                face: {
                    kind: 'character',
                    name: character.name,
                    film: character.film.title,
                    released: character.film.year,
                    actor: character.actor,
                    quote: character.quote,
                },
            };
        }
        if (roster) {
            faces.team = {
                ...frame,
                keyArt: keyArt.team,
                team: rosterStrips(roster),
                face: {
                    kind: 'team',
                    team,
                    since: roster.picks[0].year,
                    picks: roster.picks.map((p) => ({
                        number: p.number,
                        name: p.character.name,
                    })),
                    coach: roster.coach
                        ? { name: roster.coach.name, face: twinPortrait(roster.coach) }
                        : null,
                },
            };
        }
        return faces;
    }, [year, member, accent, keyArt, favourite, picks, closing, age, character, roster, team]);
    const kinds = (['sheet', 'age', 'character', 'team'] as const).filter((kind) => contents[kind]);

    const [face, setFace] = useState<PosterFaceKind>('sheet');
    /** The faces left since the slide came up, which come back simply there. */
    const [left, setLeft] = useState<ReadonlySet<PosterFaceKind>>(() => new Set());
    const show = (next: PosterFaceKind) => {
        if (next === face) return;
        setLeft((seen) => new Set(seen).add(face));
        setFace(next);
    };
    const turn = (by: number) =>
        show(kinds[(kinds.indexOf(face) + by + kinds.length) % kinds.length]);
    const content = contents[face]!;

    // A swipe across the card turns it, rather than the deck's page.
    const press = useRef<{ x: number; y: number } | null>(null);
    const swipe =
        kinds.length > 1
            ? {
                  'data-deck-explore': '',
                  onPointerDown: (event: React.PointerEvent) => {
                      press.current = { x: event.clientX, y: event.clientY };
                  },
                  onPointerUp: (event: React.PointerEvent) => {
                      const start = press.current;
                      press.current = null;
                      if (!start) return;
                      const dx = event.clientX - start.x;
                      if (
                          Math.abs(dx) > FACE_SWIPE_PX &&
                          Math.abs(dx) > Math.abs(event.clientY - start.y)
                      ) {
                          turn(dx < 0 ? 1 : -1);
                      }
                  },
                  onPointerCancel: () => {
                      press.current = null;
                  },
              }
            : {};

    /** The faces whose key art is in (or given up on), so their image can be drawn from the cache. */
    const [artReady, setArtReady] = useState<ReadonlySet<PosterFaceKind>>(() => new Set());
    const markReady = (kind: PosterFaceKind) =>
        setArtReady((ready) => (ready.has(kind) ? ready : new Set(ready).add(kind)));

    // A phone's share sheet only opens straight from a tap, so there each
    // face's image is drawn ahead of time, once its card's art is in, so it's
    // drawn from the cache rather than racing the card for the network.
    // Anywhere else it's drawn when asked for.
    const [shares] = useState(sharesFiles);
    const pending = useRef(new Map<PosterFaceKind, Promise<RenderedPoster | null>>());
    useEffect(() => {
        pending.current.clear();
    }, [contents]);
    useEffect(() => {
        if (shares && artReady.has(face) && !pending.current.has(face)) {
            pending.current.set(face, renderPoster(content));
        }
    }, [shares, artReady, face, content]);

    const [saveState, setSaveState] = useState<SaveState>('idle');
    const save = async () => {
        const kind = face;
        const drawn = contents[kind]!;
        setSaveState('working');
        try {
            let job = pending.current.get(kind) ?? renderPoster(drawn);
            pending.current.set(kind, job);
            let poster = await job;
            // One drawn ahead of time whose key art didn't come in (a slow
            // network, say) is drawn again rather than handed over bare.
            if (poster && !poster.complete) {
                job = renderPoster(drawn);
                pending.current.set(kind, job);
                poster = await job;
            }
            if (!poster) {
                pending.current.delete(kind);
                setSaveState('failed');
                return;
            }
            // Never keep one without its art: the next tap tries again.
            if (!poster.complete) pending.current.delete(kind);
            await deliverPoster(
                poster.blob,
                posterFilename(year, member.name, kind),
                `${member.name}'s ${year}`
            );
            setSaveState('idle');
        } catch {
            pending.current.delete(kind);
            setSaveState('failed');
        }
    };

    const SaveIcon = shares ? ArrowUpOnSquareIcon : ArrowDownTrayIcon;
    const faceName = face === 'sheet' ? 'poster' : FACE_LABELS[face].toLowerCase();
    const saveLabel =
        saveState === 'working'
            ? 'Making the image…'
            : saveState === 'failed'
              ? 'Couldn’t make the image — try again'
              : `${shares ? 'Share' : 'Save'} ${member.name}'s ${year} ${faceName} as an image`;
    // An icon only, so it takes next to no room from the card.
    const saveButton = (
        <button
            type="button"
            onClick={save}
            disabled={saveState === 'working'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-950 shadow-lg transition hover:brightness-110 disabled:opacity-60"
            style={{ backgroundColor: accent }}
            aria-label={saveLabel}
            title={saveLabel}
        >
            {saveState === 'failed' ? (
                <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
                <SaveIcon
                    className={`h-4 w-4 ${saveState === 'working' ? 'animate-pulse' : ''}`}
                    aria-hidden="true"
                />
            )}
        </button>
    );

    // The face the slide opens on prints with the rest of the sheet; one
    // switched to prints its middle from the moment it's shown; one seen
    // before is simply there.
    const from = left.size ? FACE_PRINT_AT : PRINT.shelf;
    const replay = left.has(face);
    // The age twin's face, faded into the corner: on the age face, and on the
    // team's, where they're its coach.
    const cornerFace =
        content.face.kind === 'age'
            ? content.face.twin?.face
            : content.face.kind === 'team'
              ? content.face.coach?.face
              : null;
    const middle =
        content.face.kind === 'sheet' ? (
            <SheetBody
                face={content.face}
                favouriteScore={favourite?.score ?? null}
                accent={accent}
                from={from}
            />
        ) : content.face.kind === 'age' ? (
            <AgeBody face={content.face} accent={accent} from={from} />
        ) : content.face.kind === 'team' ? (
            <TeamBody face={content.face} accent={accent} from={from} />
        ) : (
            <CharacterBody face={content.face} from={from} />
        );

    return (
        <Slide reel={reel} reelBehind className="text-center">
            <div className="flex flex-col items-center lg:flex-row lg:justify-center lg:gap-12">
                <Reveal className="w-full lg:w-auto">
                    <figure
                        className={`@container relative mx-auto mt-3 aspect-[2/3] sm:mt-4 w-[var(--card-w)] overflow-hidden rounded-md bg-[#030614] ${CARD_WIDTH} ${
                            kinds.length > 1 ? 'touch-pan-y select-none' : ''
                        }`}
                        style={{
                            boxShadow: `0 0 0 1px ${accent}40, 0 30px 80px -24px ${accent}66`,
                        }}
                        aria-label={`${member.name}'s ${year}, as a ${faceName}`}
                        data-card=""
                        {...swipe}
                    >
                        {/* Clipped to its own box, so the slow push in never
                            spills an unshaded band of the still below the fade.
                            Each face's art dissolves in over the last's. */}
                        <Print
                            at={PRINT.art}
                            motionAs="settle"
                            className="absolute inset-x-0 top-0 h-[58%] overflow-hidden"
                        >
                            <AnimatePresence initial={false}>
                                <motion.div
                                    key={face}
                                    className="absolute inset-0"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: FACE_DISSOLVE_S, ease: 'easeInOut' }}
                                >
                                    {content.team ? (
                                        <TeamPhoto
                                            strips={content.team}
                                            bleed
                                            forCanvas
                                            onReady={() => markReady(face)}
                                            className="h-full w-full"
                                        />
                                    ) : (
                                        <KeyArt
                                            stills={content.keyArt}
                                            focus={content.artFocus}
                                            onReady={() => markReady(face)}
                                        />
                                    )}
                                </motion.div>
                            </AnimatePresence>
                        </Print>
                        <div
                            className="absolute inset-x-0 top-0"
                            style={{
                                height: `calc(58% + ${SHADE_BLEED})`,
                                backgroundImage: ART_SHADE,
                            }}
                            aria-hidden="true"
                        />
                        <div
                            className="absolute inset-0"
                            style={{
                                backgroundImage: `radial-gradient(ellipse 90% 55% at 50% 112%, ${accent}52, transparent 70%)`,
                            }}
                            aria-hidden="true"
                        />

                        {cornerFace && (
                            <Print
                                key={cornerFace}
                                at={from + (content.face.kind === 'team' ? 1.1 : 0.3)}
                                motionAs="whisper"
                                className="pointer-events-none absolute inset-0"
                            >
                                <img
                                    src={canvasUrl(cornerFace)}
                                    crossOrigin="anonymous"
                                    alt=""
                                    className="absolute max-w-none object-cover"
                                    style={TWIN_FACE_BOX}
                                    onError={(e) => (e.currentTarget.style.display = 'none')}
                                />
                            </Print>
                        )}
                        <Print
                            at={PRINT.masthead}
                            motionAs="whisper"
                            className="absolute inset-x-0 top-[6.5cqw]"
                        >
                            <p className="font-sans text-[2.6cqw] font-semibold uppercase tracking-[0.35em] text-slate-100">
                                The Criterion Club
                            </p>
                        </Print>

                        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-[6cqw] pb-[5cqw]">
                            <Print at={PRINT.face} from={1.18}>
                                <div
                                    className="rounded-full bg-slate-950 p-[1.1cqw]"
                                    style={{ boxShadow: `0 0 0 0.55cqw ${accent}` }}
                                    data-card-avatar=""
                                >
                                    <CircularImage
                                        src={member.image}
                                        alt={member.name}
                                        size="w-[18cqw] h-[18cqw]"
                                        className="!border-0"
                                    />
                                </div>
                            </Print>
                            <Print at={PRINT.name} rise={14} className="mt-[3cqw] w-full">
                                <p className="truncate font-serif text-[8cqw] leading-none text-slate-50">
                                    {member.name}'s
                                </p>
                            </Print>
                            <Print at={PRINT.year} rise={18}>
                                <p
                                    className="font-serif text-[25cqw] leading-[0.9] tracking-[-0.03em]"
                                    style={{ color: accent }}
                                >
                                    {year}
                                </p>
                            </Print>

                            {/* The face's own middle: the last fades out, then this prints in. */}
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div
                                    key={face}
                                    className="flex w-full flex-col items-center"
                                    exit={{ opacity: 0, transition: { duration: 0.18 } }}
                                >
                                    {replay ? (
                                        <SettledContext.Provider value>
                                            {middle}
                                        </SettledContext.Provider>
                                    ) : (
                                        middle
                                    )}
                                </motion.div>
                            </AnimatePresence>

                            <Print at={PRINT.billing} rise={36}>
                                <p className="mt-[3.5cqw] max-w-full truncate font-sans text-[1.9cqw] font-medium uppercase tracking-[0.28em] text-slate-500">
                                    criterionclub.org
                                </p>
                            </Print>
                        </div>
                        <Sheen at={PRINT.sheen} />
                    </figure>
                </Reveal>

                <Reveal step={stepAt(PRINT.save)}>
                    <div className="mt-4 flex items-center justify-center gap-3 lg:mt-0 lg:flex-col">
                        {kinds.length > 1 && (
                            <div
                                role="tablist"
                                aria-label="Poster faces"
                                className="flex rounded-full bg-slate-950/60 p-1 ring-1 ring-slate-100/10 backdrop-blur-sm"
                            >
                                {kinds.map((kind) => (
                                    <button
                                        key={kind}
                                        type="button"
                                        role="tab"
                                        aria-selected={kind === face}
                                        onClick={() => show(kind)}
                                        className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                                            kind === face
                                                ? 'text-slate-950'
                                                : 'text-slate-300 hover:text-slate-50'
                                        }`}
                                        style={
                                            kind === face ? { backgroundColor: accent } : undefined
                                        }
                                    >
                                        {FACE_LABELS[kind]}
                                    </button>
                                ))}
                            </div>
                        )}
                        <Pulse at={PRINT.pulse} accent={accent}>
                            {saveButton}
                        </Pulse>
                    </div>
                </Reveal>
            </div>
        </Slide>
    );
};

/** The small caps over a group on the shelf. */
const ShelfLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <p className="mb-[1.4cqw] font-sans text-[2cqw] font-semibold uppercase tracking-[0.25em] text-slate-400">
        {children}
    </p>
);

export default MemberClosing;
