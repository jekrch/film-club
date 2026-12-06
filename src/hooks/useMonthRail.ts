import { useEffect, useRef, useState } from 'react';

/**
 * The state behind a log page's rail of months (see `components/common/SideRail`):
 * which month is being read, and jumping to one.
 */

/** One month the log can jump to. `key` is `YYYY-MM`. */
export interface RailMonth {
    key: string;
    count: number;
}

/** The id a month's section carries, which the rail scrolls to and watches. */
export const monthSectionId = (key: string): string => `month-${key}`;

/**
 * The month whose section is under the top of the window, for the rail to mark.
 *
 * A scroll listener rather than an IntersectionObserver: the question is "which
 * heading did the reader last pass", which is the last section whose top is
 * above a line near the top of the window, and that's one cheap pass over a few
 * dozen rects per frame.
 */
export const useActiveMonth = (keys: string[]): string | null => {
    const [active, setActive] = useState<string | null>(keys[0] ?? null);
    const joined = keys.join(',');

    useEffect(() => {
        const list = joined ? joined.split(',') : [];
        if (list.length === 0) {
            setActive(null);
            return;
        }
        let frame = 0;
        const measure = () => {
            frame = 0;
            // At the foot of the page the last months can't scroll up to the
            // line, so there the line drops to the last one in view: otherwise
            // a jump to one of them would mark a month before it.
            const atBottom =
                window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
            const line = atBottom ? window.innerHeight - 120 : 140;
            let current = list[0];
            for (const key of list) {
                const section = document.getElementById(monthSectionId(key));
                if (!section) continue;
                if (section.getBoundingClientRect().top <= line) current = key;
                else break;
            }
            setActive(current);
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };
        measure();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            if (frame) cancelAnimationFrame(frame);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
        };
    }, [joined]);

    return active;
};

/**
 * Scrolls to a month's section once it exists.
 *
 * A month can sit past the page's "Show more" cut, so the page first widens
 * what it shows and then asks for the scroll; the section turns up a render
 * later. Returns the function the rail calls with the month's key.
 */
export const useMonthJump = (
    reduceMotion: boolean,
    reveal: (key: string) => void,
    rendered: unknown
): ((key: string) => void) => {
    const [pending, setPending] = useState<string | null>(null);
    /** Undoes the last jump's follow-up: its timers, observer and listeners. */
    const settling = useRef<(() => void) | null>(null);

    useEffect(() => () => settling.current?.(), []);

    useEffect(() => {
        if (!pending) return;
        const section = document.getElementById(monthSectionId(pending));
        if (!section) return;
        setPending(null);
        settling.current?.();

        // The rows a jump pages in keep settling for a while after they render:
        // long reviews measure themselves and clamp, and every row's reactions
        // arrive over the network, a few seconds late on a phone. Anything that
        // changes height above the month pushes it down the screen, and Safari
        // has no scroll anchoring to hold it in place. So the month is held at
        // the top while the page settles: re-aligned whenever the layout around
        // it changes, until it has been still for a while or the reader takes over.
        const align = () => {
            const want = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
            const off = section.getBoundingClientRect().top - want;
            if (Math.abs(off) > 4) window.scrollBy({ top: off, behavior: 'auto' });
        };

        // Smooth only over a short way: across a few years of log it is a long
        // blur that lands late, and is the scroll most likely to be thrown off.
        // It waits a beat first, for the clamps to have measured.
        const start = () => {
            const far = Math.abs(section.getBoundingClientRect().top) > window.innerHeight * 2;
            const smooth = !reduceMotion && !far;
            section.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
            // A smooth scroll is left to finish before anything pins it.
            timers.push(window.setTimeout(pin, smooth ? 900 : 0));
        };

        let observer: ResizeObserver | null = null;
        const pin = () => {
            align();
            if (typeof ResizeObserver === 'undefined') return;
            observer = new ResizeObserver(() => align());
            // The month's own ancestors, not the body: the body is held to the
            // window's height and the page overflows it, so it never resizes.
            // Anything that grows above the month grows one of these.
            for (
                let node = section.parentElement;
                node && node !== document.body;
                node = node.parentElement
            )
                observer.observe(node);
        };

        const timers: number[] = [window.setTimeout(start, 150)];
        // Long enough for a slow connection's reactions to land.
        timers.push(window.setTimeout(() => stop(), 6000));

        const takeover = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
        const stop = () => {
            timers.forEach((timer) => window.clearTimeout(timer));
            observer?.disconnect();
            takeover.forEach((type) => window.removeEventListener(type, stop));
            if (settling.current === stop) settling.current = null;
        };
        // Added a frame late, so the tap or keypress that made the jump isn't
        // read as the reader taking over from it.
        requestAnimationFrame(() => {
            if (settling.current !== stop) return;
            takeover.forEach((type) => window.addEventListener(type, stop, { passive: true }));
        });
        settling.current = stop;
    }, [pending, rendered, reduceMotion]);

    return (key: string) => {
        reveal(key);
        setPending(key);
    };
};
