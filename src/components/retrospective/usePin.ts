import { useLayoutEffect, type RefObject } from 'react';

/** The most of the frame's height a headline may take and still be held at the top. */
const MAX_PIN = 0.4;
/** How far below the headline the band behind it takes to fade away, in pixels. */
const FADE_PX = 40;
/** How far the frame scrolls before the band is all there, in pixels. */
const FULL_BY_PX = 20;

/**
 * On a slide that scrolls, holds its headline at the top while the rest
 * scrolls under it, so the reader never loses what the slide is about.
 *
 * The headline is the slide's first line when it carries an {@link Eyebrow}
 * (marked `data-eyebrow`); a slide that opens some other way has none to hold.
 * Nor does one whose headline would take more than {@link MAX_PIN} of the
 * room, where holding it would leave too little to scroll through.
 *
 * What scrolls under it fades into a soft band behind it rather than meeting
 * an edge: `band`, laid over the slide from its top (or from under the reel,
 * where the reel runs above it) down a little past the headline, faded out
 * at its foot. It comes up as the frame scrolls, as strong as what has
 * slid under it. The band
 * is outside the scrolling frame, so it isn't cut off at the frame's top
 * the way anything inside it would be.
 *
 * Written to the elements rather than through React, like the squeeze (see
 * `useSqueeze`), and measured after it, so it sees the slide as it settles.
 */
export function usePin(
    frameRef: RefObject<HTMLElement | null>,
    contentRef: RefObject<HTMLElement | null>,
    bandRef: RefObject<HTMLElement | null>,
    fromFrame: boolean
) {
    useLayoutEffect(() => {
        const frame = frameRef.current;
        const content = contentRef.current;
        const band = bandRef.current;
        const pin = content?.firstElementChild as HTMLElement | null | undefined;
        if (!frame || !content || !band || !pin?.querySelector('[data-eyebrow]')) return;
        if (typeof ResizeObserver === 'undefined') return;

        const release = () => {
            delete pin.dataset.pinned;
            pin.style.removeProperty('top');
            band.style.display = 'none';
        };

        const measure = () => {
            const scrolls = frame.scrollHeight > frame.clientHeight + 1;
            if (!scrolls || pin.offsetHeight > frame.clientHeight * MAX_PIN) return release();
            const pad = parseFloat(getComputedStyle(frame).paddingTop) || 0;
            const top = fromFrame ? frame.offsetTop : 0;
            pin.dataset.pinned = '';
            // Sticky insets count from inside the frame's padding already.
            pin.style.top = '0px';
            band.style.display = '';
            band.style.top = `${top}px`;
            band.style.height = `${frame.offsetTop + pad + pin.offsetHeight + FADE_PX - top}px`;
        };

        // As strong as what has scrolled under: none at the top, all of it
        // by the time a line's height has gone by.
        const onScroll = () => {
            band.style.opacity = String(Math.min(1, frame.scrollTop / FULL_BY_PX));
        };

        measure();
        onScroll();
        const observer = new ResizeObserver(measure);
        observer.observe(frame);
        observer.observe(content);
        frame.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            observer.disconnect();
            frame.removeEventListener('scroll', onScroll);
            release();
        };
    }, [frameRef, contentRef, bandRef, fromFrame]);
}
