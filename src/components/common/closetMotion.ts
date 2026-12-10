import type { Transition } from 'framer-motion';

/**
 * How the profile's and the almanac's closet sections re-sort when box sets
 * are counted or not. Rows and posters that leave fade out, those that stay
 * glide to their new places, and new ones rise in; the list's height eases
 * alongside on `AnimatedHeight`, whose curve and timing these share.
 *
 * Wrap the section in `<MotionConfig reducedMotion="user">`: with reduced
 * motion asked for, the glides and scales drop and only the fades are left.
 */
const EASE = [0.22, 1, 0.36, 1] as const;
const GLIDE: Transition = { duration: 0.26, ease: EASE };
/** Typed, so `ease` stays a named easing rather than widening to `string`. */
const FADE_OUT: Transition = { duration: 0.16, ease: 'easeOut' };

/** `layout="position"`, not `layout`: a row that only moves shouldn't stretch its text. */
export const closetRowMotion = {
    layout: 'position' as const,
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, transition: FADE_OUT },
    transition: GLIDE,
};

export const closetPosterMotion = {
    layout: 'position' as const,
    initial: { opacity: 0, scale: 0.85 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.85, transition: FADE_OUT },
    transition: GLIDE,
};
