import { useLayoutEffect, useRef, type RefObject } from 'react';
import { animate, useMotionValue } from 'framer-motion';
import { prefersReducedMotion } from '../../utils/motion';
import { SPRING } from './slides/format';

/**
 * How long after `key` changes a move is still the reader's doing, in
 * milliseconds: long enough for what's leaving to fade out first and for
 * what comes in to settle (a picture loading, the squeeze refitting).
 */
const ARMED_MS = 1000;

/**
 * When the reader swaps part of a slide for something taller or shorter, the
 * slide's centred column moves to recentre on it. This makes it glide there
 * from where it was rather than jump.
 *
 * `content` is the slide's centred box (see Slide). Its layout top is
 * watched for as long as the slide is up; a move within {@link ARMED_MS} of
 * `key` changing is eased out with a `translate` that starts where the box
 * was and springs to nothing, and any other move (the window resizing, the
 * slide arriving) is simply taken. The `translate` property, not
 * `transform`, so it sits on top of the squeeze's `scale` (see
 * `useSqueeze`) rather than replacing it, and since it never touches layout
 * the squeeze and the pin measure the slide as it really sits.
 *
 * It plays on a settled slide too, since it answers the reader's hand; only
 * a reader who has asked for less motion gets the jump.
 *
 * Slide calls this after `useSqueeze`, whose observer is then made first and
 * reports first, so a glide aims for where the box ends up once refitted.
 */
export function useGlide(contentRef: RefObject<HTMLElement | null>, key: unknown) {
    const offset = useMotionValue(0);
    /** The box's layout top as of the last look. */
    const last = useRef<number | null>(null);
    const armedUntil = useRef(0);
    const measure = useRef<() => void>(() => {});

    useLayoutEffect(() => {
        const content = contentRef.current;
        if (!content) return;
        const unsubscribe = offset.on('change', (v) => {
            if (Math.abs(v) < 0.5) content.style.removeProperty('translate');
            else content.style.translate = `0 ${v}px`;
        });

        measure.current = () => {
            const top = content.offsetTop;
            const moved = last.current === null ? 0 : top - last.current;
            last.current = top;
            if (!moved) return;
            // Not the reader's doing: it's simply where it now is.
            if (performance.now() > armedUntil.current || prefersReducedMotion()) return;
            // Put it back where it was, then let it go.
            const velocity = offset.getVelocity();
            offset.jump(offset.get() - moved);
            animate(offset, 0, { ...SPRING, velocity });
        };
        measure.current();

        if (typeof ResizeObserver === 'undefined') return unsubscribe;
        const observer = new ResizeObserver(() => measure.current());
        observer.observe(content);
        if (content.parentElement) observer.observe(content.parentElement);
        return () => {
            observer.disconnect();
            unsubscribe();
            offset.stop();
            content.style.removeProperty('translate');
        };
    }, [contentRef, offset]);

    // Armed when the key changes, and looked at once straight away, in case
    // the change itself moved the box (the observer catches anything after).
    const first = useRef(true);
    useLayoutEffect(() => {
        if (first.current) {
            first.current = false;
            return;
        }
        armedUntil.current = performance.now() + ARMED_MS;
        measure.current();
    }, [key]);
}
