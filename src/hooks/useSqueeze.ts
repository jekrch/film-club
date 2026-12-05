import { useLayoutEffect, useRef } from 'react';

/** How finely the squeeze is found: to 1/128, under a percent. */
const STEPS = 7;

/**
 * The smallest a slide is shrunk, whole, to keep it from scrolling. Below
 * this it would read as a smaller print of the others, and scrolling at full
 * size is the better of the two. Generous enough that a slide only a little
 * too tall never scrolls: a scroll is worth it only for a lot more slide.
 */
export const MIN_SHRINK = 0.75;

/** How finely the shrink is found, and how many nudges it gets to land. */
const SHRINK_STEP = 0.005;
const SHRINK_TRIES = 6;

/**
 * Fits a slide to its frame without scrolling, in two stages.
 *
 * First the squeeze: how much its give-way dimensions have to give, set on
 * the frame as `--squeeze`, 0 when it fits as it is, up to 1 when everything
 * that can give has given. A slide marks those dimensions (see `give` and
 * `.retro-give-aspect`), each running from its full value at 0 to its
 * tightest at 1. This tries the slide at 0, then at 1, and if it fits only at
 * 1 searches between them for the least squeeze that fits, so nothing gives
 * more than it has to.
 *
 * Then, for a slide still a little too tall with everything given, the
 * shrink: the whole of it is scaled down from its top, just enough to fit,
 * and its margin pulled up by what that saves so it centres on its new
 * height. Never below {@link MIN_SHRINK}: a slide that would need more is
 * left at full size, unsqueezed, to scroll, since one that is cramped and
 * scrolling both is the worst of both.
 *
 * `frame` is the scrolling box and `content` the box inside it that holds
 * everything. Whenever either changes size it is measured again; the trial
 * layouts happen between frames, so none is ever painted. The result is
 * written to the elements rather than through React, so a resize doesn't
 * re-render the slide and restart anything animating in it. Without
 * `ResizeObserver` (jsdom) the slide simply scrolls, as it would anyway.
 */
export function useSqueeze() {
    const frameRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const frame = frameRef.current;
        const content = contentRef.current;
        if (!frame || !content || typeof ResizeObserver === 'undefined') return;

        const set = (squeeze: number) => {
            if (squeeze > 0) frame.style.setProperty('--squeeze', String(squeeze));
            else frame.style.removeProperty('--squeeze');
        };
        const shrink = (scale: number) => {
            if (scale < 1) {
                content.style.transform = `scale(${scale})`;
                content.style.transformOrigin = '50% 0';
                content.style.marginBottom = `${content.offsetHeight * (scale - 1)}px`;
                frame.dataset.shrink = String(scale);
            } else {
                content.style.removeProperty('transform');
                content.style.removeProperty('transform-origin');
                content.style.removeProperty('margin-bottom');
                delete frame.dataset.shrink;
            }
        };
        const over = () => frame.scrollHeight - frame.clientHeight;
        const fits = (squeeze: number) => {
            set(squeeze);
            return over() <= 0;
        };

        /** With everything given, the least shrink that fits, or 1 if none will do. */
        const fitByShrinking = (): number => {
            const height = content.offsetHeight;
            if (height <= 0) return 1;
            const step = (n: number) => +(n * SHRINK_STEP).toFixed(3);
            let scale = step(Math.floor((height - over()) / height / SHRINK_STEP));
            for (let i = 0; i < SHRINK_TRIES && scale >= MIN_SHRINK; i++) {
                shrink(scale);
                if (over() <= 0) return scale;
                shrink(1);
                scale = step(Math.round(scale / SHRINK_STEP) - 1);
            }
            return 1;
        };

        const measure = () => {
            shrink(1);
            if (fits(0)) return;
            if (!fits(1)) {
                if (fitByShrinking() === 1) set(0);
                return;
            }
            let loose = 0;
            let tight = 1;
            for (let i = 0; i < STEPS; i++) {
                const mid = (loose + tight) / 2;
                if (fits(mid)) tight = mid;
                else loose = mid;
            }
            set(tight);
        };

        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(frame);
        observer.observe(content);
        return () => {
            observer.disconnect();
            set(0);
            shrink(1);
        };
    }, []);

    return { frameRef, contentRef };
}

/**
 * A length that gives way as its slide is squeezed: `from` with room to spare,
 * `to` when everything that can give has given, and whatever lies between as
 * the fit needs (see {@link useSqueeze}). For an inline style: a margin, a
 * gap, a size. A picture's shape gives the same way through
 * `.retro-give-aspect` (in index.css), which can follow the breakpoint.
 *
 * Only dimensions that can lose a little without the slide reading
 * differently should give: the room between sections, the height of a still
 * that is cropped anyway. Type and figures keep their size through the
 * squeeze; only a slide still a little too tall after it is shrunk, whole.
 */
export const give = (from: string, to: string): string =>
    `calc(${from} + (${to} - ${from}) * var(--squeeze, 0))`;
