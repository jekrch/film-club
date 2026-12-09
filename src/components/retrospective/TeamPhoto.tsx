import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    canvasUrl,
    focusCrop,
    focusFor,
    stripFaceY,
    stripTarget,
    teamStrips,
    type TeamStripArt,
    type TeamStripBox,
} from './posterImage';

/** How long the strips get to load before the photo counts as ready. */
const READY_WAIT_MS = 4000;

interface TeamPhotoProps {
    strips: TeamStripArt[];
    /** Run the strips off both sides, to fill a box edge to edge. */
    bleed?: boolean;
    /** Load each still as the saved image loads it (see `canvasUrl`), so that's cached. */
    forCanvas?: boolean;
    /**
     * The height, as a share of the photo's, that a marked face is kept above
     * (see `stripFaceY`): read off the photo's own box as each picture loads.
     */
    clear?: (box: HTMLElement) => number | undefined;
    /** Once every strip's picture is in, or given up on, or it has had long enough. */
    onReady?: () => void;
    /** Around each strip's picture, inside its cut: to bring it in, say. */
    wrap?: (i: number, picture: React.ReactNode) => React.ReactNode;
    /** Over each strip, inside its cut: a number, a bar. */
    overlay?: (i: number, box: TeamStripBox) => React.ReactNode;
    /**
     * Each strip's backing, behind its picture until it loads. Leave it off
     * for a photo whose strips come in one by one, so empty slots don't sit
     * waiting over what's behind them; `wrap` can bring the backing in with
     * the picture.
     */
    backed?: boolean;
    className?: string;
    style?: React.CSSProperties;
}

/**
 * A team photo cut from several stills: a leaning strip of each, side by
 * side, each still placed so the face in it sits in the middle of its strip
 * (see `stripTarget`); the saved card draws the same strips (`teamStrips`).
 * It fills its own box, which sets its size.
 */
const TeamPhoto: React.FC<TeamPhotoProps> = ({
    strips,
    bleed = false,
    forCanvas = false,
    clear,
    onReady,
    wrap = (_, picture) => picture,
    overlay,
    backed = true,
    className = '',
    style,
}) => {
    const box = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const measure = () => el.offsetWidth && setSize({ w: el.offsetWidth, h: el.offsetHeight });
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const ready = useRef(onReady);
    ready.current = onReady;
    const settled = useRef(new Set<number>());
    const settle = (i: number) => {
        settled.current.add(i);
        if (settled.current.size >= strips.length) ready.current?.();
    };
    useEffect(() => {
        const timer = window.setTimeout(() => ready.current?.(), READY_WAIT_MS);
        return () => window.clearTimeout(timer);
    }, []);

    const boxes = teamStrips(strips.length, size ? size.h / size.w : 0.6, bleed);
    return (
        <div
            ref={box}
            className={`relative overflow-hidden ${className}`}
            style={style}
            aria-hidden="true"
        >
            {boxes.map((strip, i) => (
                <div
                    key={i}
                    className={`absolute inset-y-0 overflow-hidden ${backed ? 'bg-slate-900' : ''}`}
                    style={{
                        left: `${strip.left * 100}%`,
                        width: `${strip.width * 100}%`,
                        clipPath: `polygon(${strip.clip
                            .map(([x, y]) => `${x * 100}% ${y * 100}%`)
                            .join(', ')})`,
                    }}
                >
                    {wrap(
                        i,
                        <StripPicture
                            art={strips[i]}
                            box={size && { w: strip.width * size.w, h: size.h }}
                            strip={strip}
                            forCanvas={forCanvas}
                            clear={clear && (() => (box.current ? clear(box.current) : undefined))}
                            onSettled={() => settle(i)}
                        />
                    )}
                    {overlay?.(i, strip)}
                </div>
            ))}
        </div>
    );
};

/** A still filling its strip from the middle, for before it's measured or with no face to find. */
const COVER: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
};

/**
 * One strip's still: the first of its stills that loads (each tried as the
 * canvas loads it, then plainly, when `forCanvas`), placed to put the face at
 * the target once it's loaded and measured.
 */
const StripPicture: React.FC<{
    art: TeamStripArt;
    box: { w: number; h: number } | null;
    strip: TeamStripBox;
    forCanvas: boolean;
    clear?: () => number | undefined;
    onSettled: () => void;
}> = ({ art, box, strip, forCanvas, clear, onSettled }) => {
    const [attempt, setAttempt] = useState(0);
    const [natural, setNatural] = useState<{ w: number; h: number; clear?: number } | null>(
        null
    );
    const tries = forCanvas ? 2 : 1;
    const still = art.stills[Math.floor(attempt / tries)];
    const plain = !forCanvas || attempt % 2 === 1;
    const settled = useRef(onSettled);
    settled.current = onSettled;
    useEffect(() => {
        if (!still) settled.current();
    }, [still]);
    if (!still) return null;
    const src = plain ? still : canvasUrl(still);
    let placed = COVER;
    if (box && natural) {
        // A still with no face marked is centred on its middle.
        const marked = focusFor(still, art.focus);
        const point = marked ?? { x: 0.5, y: 0.5 };
        const { sx, sy, sw, sh } = focusCrop(
            natural.w,
            natural.h,
            box.w,
            box.h,
            point,
            stripTarget(strip, stripFaceY(point.y, !!marked, natural.clear))
        );
        placed = {
            position: 'absolute',
            maxWidth: 'none',
            width: `${(natural.w / sw) * 100}%`,
            height: `${(natural.h / sh) * 100}%`,
            left: `${(-sx / sw) * 100}%`,
            top: `${(-sy / sh) * 100}%`,
        };
    }
    return (
        <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            crossOrigin={plain ? undefined : 'anonymous'}
            style={placed}
            onLoad={(e) => {
                const img = e.currentTarget;
                setNatural({ w: img.naturalWidth, h: img.naturalHeight, clear: clear?.() });
                settled.current();
            }}
            onError={() => {
                setNatural(null);
                setAttempt((n) => n + 1);
            }}
        />
    );
};

export default TeamPhoto;
