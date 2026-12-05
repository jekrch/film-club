import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

/** How often the frame looks for something newly in, in milliseconds. */
const LOOK_EVERY_MS = 120;
/** Below this a line is still on its way in; above it, it's in. */
const IN_OPACITY = 0.05;
/** How long to keep looking after the last line was seen on its way, in case more is coming. */
const LINGER_MS = 2000;
/** Never longer than this, whatever the slide. */
const GIVE_UP_MS = 20000;
/**
 * How far past the frame a slide has to run, in pixels and as a share of the
 * frame's height, whichever is more, before it's worth following. Less than
 * that is a nudge, not a scroll, and the frame stays put: a line rising into
 * place, or a slide only just too tall, would otherwise jolt it a few pixels.
 */
const FOLLOW_OVER_PX = 96;
const FOLLOW_OVER_SHARE = 0.15;

/** Whether `frame` runs far enough past its bottom to be worth following. */
const runsLong = (frame: HTMLElement): boolean =>
    frame.scrollHeight - frame.clientHeight >
    Math.max(FOLLOW_OVER_PX, frame.clientHeight * FOLLOW_OVER_SHARE);

/** Whether `el` can be seen: it and everything around it, up to `root`, has come in. */
const isIn = (el: HTMLElement, root: HTMLElement): boolean => {
    for (let at: HTMLElement | null = el; at && at !== root; at = at.parentElement) {
        if (parseFloat(getComputedStyle(at).opacity) < IN_OPACITY) return false;
    }
    return true;
};

/**
 * On a slide that scrolls a good way, follows its lines down as they come
 * in, so nothing arrives out of sight below the fold: each time a line fades
 * in under the frame's bottom edge, the frame scrolls just far enough to show
 * it, or to bring its top to the top of the frame if it's taller than that.
 * It only ever scrolls down.
 *
 * A line coming in is anything in `content` that Motion is fading in (it
 * carries its opacity inline). Whatever is already there when the slide
 * starts is left where it is, so the reader always starts at the top. It
 * stops for good the moment the reader touches, clicks or scrolls the frame
 * themselves, and once nothing more is coming. A settled slide has nothing
 * coming in, so it isn't followed, and nor is one that runs only a little
 * past the frame (see {@link FOLLOW_OVER_PX}).
 */
export function useFollow(
    frameRef: RefObject<HTMLElement | null>,
    contentRef: RefObject<HTMLElement | null>,
    settled: boolean
) {
    useEffect(() => {
        const frame = frameRef.current;
        const content = contentRef.current;
        if (settled || !frame || !content || typeof getComputedStyle === 'undefined') return;

        const seen = new WeakSet<Element>();
        const started = performance.now();
        let lastPending = started;
        let first = true;
        let timer = 0;
        /** Where the frame is headed, so a line landing mid-glide never sends it back up. */
        let goal = 0;

        const stop = () => {
            window.clearInterval(timer);
            frame.removeEventListener('wheel', stop);
            frame.removeEventListener('touchstart', stop);
            frame.removeEventListener('mousedown', stop);
        };

        const look = () => {
            const now = performance.now();
            if (now - started > GIVE_UP_MS || now - lastPending > LINGER_MS) return stop();
            const room = frame.getBoundingClientRect();
            const style = getComputedStyle(frame);
            // Under a held headline (see usePin), the room starts below it.
            const held = content.querySelector<HTMLElement>(':scope > [data-pinned]');
            const top = held
                ? held.getBoundingClientRect().bottom + 8
                : room.top + parseFloat(style.paddingTop);
            const bottom = room.bottom - parseFloat(style.paddingBottom);
            let by = 0;
            for (const el of content.querySelectorAll<HTMLElement>('[style*="opacity"]')) {
                if (seen.has(el)) continue;
                if (!isIn(el, content)) {
                    lastPending = now;
                    continue;
                }
                seen.add(el);
                if (first) continue;
                const line = el.getBoundingClientRect();
                if (line.height > 0 && line.bottom > bottom) {
                    by = Math.max(by, Math.min(line.bottom - bottom, line.top - top));
                }
            }
            first = false;
            if (by > 1 && runsLong(frame)) {
                goal = Math.max(goal, frame.scrollTop + by);
                frame.scrollTo({
                    top: goal,
                    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
                });
            }
        };

        frame.addEventListener('wheel', stop, { passive: true });
        frame.addEventListener('touchstart', stop, { passive: true });
        frame.addEventListener('mousedown', stop);
        timer = window.setInterval(look, LOOK_EVERY_MS);
        look();
        return stop;
    }, [frameRef, contentRef, settled]);
}
