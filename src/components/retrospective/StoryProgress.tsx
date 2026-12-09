import React, { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

interface StoryProgressProps {
    count: number;
    index: number;
    /** Milliseconds the current slide runs for when advancing on its own; null when it isn't. */
    runMs: number | null;
    paused: boolean;
    /** Changes whenever the slide's clock restarts, so the fill starts over. */
    restartKey?: number;
    /**
     * By hand: how long the current slide takes to come in, in ms, which its
     * segment fills over; 0 for one that's simply there, null until it's known.
     */
    fillMs?: number | null;
    accent: string;
    /** Jumps to a slide. */
    onSelect: (index: number) => void;
}

/** How quickly a segment finishes filling once its slide has been landed by a tap. */
const CATCH_UP_MS = 250;

/**
 * The current slide's segment by hand: it fills as the slide's lines come in,
 * so the reader can see when there's no more to come, and gives one soft flash
 * as it fills. A slide landed early by a tap catches up at once; one simply
 * there fills in a blink.
 */
const ArrivalFill: React.FC<{ fillMs: number | null; accent: string }> = ({ fillMs, accent }) => {
    const [still] = useState(prefersReducedMotion);
    const [on, setOn] = useState(false);
    const [full, setFull] = useState(false);
    const known = fillMs !== null;
    // Started a frame after it's drawn empty, so the transition has somewhere to start from.
    useEffect(() => {
        if (!known) return;
        const frame = requestAnimationFrame(() => setOn(true));
        return () => cancelAnimationFrame(frame);
    }, [known]);
    const ms = still ? 0 : on && fillMs === 0 ? CATCH_UP_MS : (fillMs ?? 0);
    return (
        <span
            className={`block h-full w-full origin-left ${full && !still ? 'retro-segment-flash' : ''}`}
            style={{
                backgroundColor: accent,
                transform: on || still ? 'scaleX(1)' : 'scaleX(0)',
                transition: `transform ${ms}ms linear`,
            }}
            onTransitionEnd={() => setFull(true)}
        />
    );
};

/**
 * The segmented bar along the top: one segment per slide, filled behind the
 * current one. While the deck advances on its own the current segment fills over
 * the slide's run; by hand it fills as the slide comes in. Each segment is also
 * a way to its slide: the bar is thin, but each segment's hit area runs the
 * bar's full height of padding.
 */
const StoryProgress: React.FC<StoryProgressProps> = ({
    count,
    index,
    runMs,
    paused,
    restartKey,
    fillMs = 0,
    accent,
    onSelect,
}) => (
    // The segments butt up against each other, with the visual gap made of each
    // button's side padding, so sweeping the cursor along the bar never falls
    // into a dead gap and drops the hover. The hover grow is a scale rather than
    // a height change: no relayout, no fractional-pixel redraw of the caps.
    <nav className="-mx-0.5 flex" aria-label="Slides">
        {Array.from({ length: count }, (_, i) => (
            <button
                key={i}
                type="button"
                onClick={() => onSelect(i)}
                className="group flex-1 px-0.5 py-[9px]"
                aria-label={`Slide ${i + 1} of ${count}`}
                aria-current={i === index ? 'step' : undefined}
            >
                <span className="block h-[5px] scale-y-[0.6] overflow-hidden rounded-full bg-slate-100/20 transition-[scale,background-color] duration-150 group-hover:scale-y-100 group-hover:bg-slate-100/35">
                    {i < index && (
                        <span className="block h-full w-full" style={{ backgroundColor: accent }} />
                    )}
                    {i === index &&
                        (runMs ? (
                            <span
                                // Keyed on the run so a restarted timer restarts the fill.
                                key={`${index}-${runMs}-${restartKey}`}
                                className="block h-full w-full origin-left"
                                style={{
                                    backgroundColor: accent,
                                    animation: `retro-progress ${runMs}ms linear forwards`,
                                    animationPlayState: paused ? 'paused' : 'running',
                                }}
                            />
                        ) : (
                            <ArrivalFill key={index} fillMs={fillMs} accent={accent} />
                        ))}
                </span>
            </button>
        ))}
    </nav>
);

export default StoryProgress;
