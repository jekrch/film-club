import { createContext, useContext, useLayoutEffect } from 'react';

/**
 * Where a slide's lines say when they finish coming in, in seconds from the
 * slide's start. The deck gives each slide its own, keeps the latest, and
 * holds the slide on autoplay until then at least (see `readingHold`).
 * Outside a deck (a test rendering one slide) there's nobody listening.
 */
export const ArrivalContext = createContext<((seconds: number) => void) | null>(null);

/**
 * Says when something on the slide has finished coming in. `Reveal` does this
 * for every line it brings in; anything timed on its own clock (a hand of
 * posters being dealt, a card's own timeline) says so itself.
 *
 * A layout effect, so every line has reported before the deck, whose own
 * layout effect runs after its children's, works out how long to hold.
 */
export const useArrival = (seconds: number): void => {
    const report = useContext(ArrivalContext);
    useLayoutEffect(() => {
        report?.(seconds);
    }, [report, seconds]);
};
