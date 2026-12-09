import { createContext, useContext, useEffect, useLayoutEffect } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

/**
 * Where a slide's lines say when they finish coming in, in seconds from the
 * slide's start. The deck gives each slide its own, keeps the latest, and
 * holds the slide on autoplay until then at least (see `readingHold`).
 * Outside a deck (a test rendering one slide) there's nobody listening.
 */
export const ArrivalContext = createContext<((seconds: number) => void) | null>(null);

/**
 * Whether the slide is already settled: everything on it simply there, as it
 * is once it has played. The deck settles a slide the reader has seen before,
 * so going back never makes them sit through it again, and one they tap while
 * it is still coming in, so the tap lands the rest rather than skipping it.
 */
export const SettledContext = createContext(false);

/** True on a settled slide (see {@link SettledContext}). */
export const useSettled = (): boolean => useContext(SettledContext);

/**
 * True when something on a slide should simply be in its place rather than
 * move into it: on a settled slide, or for a reader who has asked for less
 * motion. Read at render, as `prefersReducedMotion` is everywhere else.
 */
export const useStill = (): boolean => {
    const settled = useContext(SettledContext);
    return settled || prefersReducedMotion();
};

/**
 * Says when something on the slide has finished coming in. `Reveal` does this
 * for every line it brings in; anything timed on its own clock (a hand of
 * posters being dealt, a card's own timeline) says so itself. On a settled
 * slide everything is in at once.
 *
 * A layout effect, so every line has reported before the deck, whose own
 * layout effect runs after its children's, works out how long to hold.
 */
export const useArrival = (seconds: number): void => {
    const report = useContext(ArrivalContext);
    const settled = useContext(SettledContext);
    useLayoutEffect(() => {
        report?.(settled ? 0 : seconds);
    }, [report, seconds, settled]);
};

/**
 * Whether the deck is playing itself right now: on autoplay, and not held,
 * paused for reading or asking to leave. A slide the deck stops on (see
 * `StorySlide.stop`) plays its own tour on it. False outside a deck.
 */
export const PlayingContext = createContext(false);

/** True while the deck plays itself (see {@link PlayingContext}). */
export const usePlaying = (): boolean => useContext(PlayingContext);

/**
 * Where a slide tells the deck the reader has opened something on it to read
 * (an explainer, say): a deck playing itself holds the slide until it's closed.
 * Outside a deck there's nobody listening.
 */
export const ReadingContext = createContext<((reading: boolean) => void) | null>(null);

/** Holds a playing deck on this slide while `reading`, and lets it go once not (or once the slide goes). */
export const useReading = (reading: boolean): void => {
    const report = useContext(ReadingContext);
    useEffect(() => {
        if (!reading || !report) return;
        report(true);
        return () => report(false);
    }, [reading, report]);
};
