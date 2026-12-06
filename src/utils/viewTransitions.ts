import type React from 'react';
import { flushSync } from 'react-dom';

/**
 * The poster morph: a poster in the films grid or on a log row grows into the
 * film page's poster (docs/ui-redesign-plan.md §8, 6.1).
 *
 * Driven by hand rather than by React Router's `viewTransition` option, which
 * only works under a data router, and this site uses a `HashRouter`. The film
 * page renders its poster on its first frame (the film is bundled and resolved
 * in a layout effect), so a synchronous navigation inside the transition is
 * enough for the browser to find both ends.
 *
 * Browsers without view transitions navigate exactly as before, and so does
 * anyone who asks for reduced motion.
 */

/** The `view-transition-name` that pairs a film's poster across pages. */
export const posterTransitionName = (imdbID: string): string =>
    `poster-${imdbID.replace(/[^a-zA-Z0-9_-]/g, '')}`;

const supported = (): boolean =>
    typeof document !== 'undefined' &&
    'startViewTransition' in document &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A link's click handler that morphs `poster` into the next page's poster of
 * the same film. Ordinary clicks only: a modified click (new tab, new window)
 * or a non-primary button is left to the browser.
 *
 * The name is set on the clicked poster alone and only for the moment of the
 * click, because the same film can sit on one page twice (the home page's
 * recent picks and its top-rated row), and two elements with one name abort
 * the whole transition.
 */
export const morphPosterOnClick =
    (
        poster: React.RefObject<HTMLElement | null>,
        imdbID: string,
        navigate: (to: string) => void,
        to: string
    ) =>
    (event: React.MouseEvent): void => {
        if (
            !supported() ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            !poster.current
        ) {
            return;
        }
        event.preventDefault();
        const element = poster.current;
        element.style.viewTransitionName = posterTransitionName(imdbID);
        document.startViewTransition(() => {
            element.style.viewTransitionName = '';
            flushSync(() => navigate(to));
        });
    };
