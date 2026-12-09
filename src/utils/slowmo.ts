/**
 * Slow motion for tuning animation, in development only: open any page with
 * `?slowmo=4` (in the hash's query, after the route, or the page's own) and
 * everything runs four times slower: Motion's animations, which run on
 * `requestAnimationFrame` and `performance.now`; the page's timers, which set
 * when lines come in and when a deck moves on; and CSS and Web Animations,
 * which are slowed through their playback rate. Reload without it to go back.
 *
 * Nothing here ships: `main.tsx` installs it only under `import.meta.env.DEV`.
 */

/** The slow-motion factor asked for in the address, or null for none. */
export const slowmoFactor = (location: Pick<Location, 'search' | 'hash'>): number | null => {
    const hashQuery = location.hash.includes('?')
        ? location.hash.slice(location.hash.indexOf('?'))
        : '';
    const asked =
        new URLSearchParams(hashQuery).get('slowmo') ??
        new URLSearchParams(location.search).get('slowmo');
    const factor = Number(asked);
    return asked !== null && Number.isFinite(factor) && factor > 0 && factor !== 1 ? factor : null;
};

/** Slows the page's clocks by `factor`. Call once, before anything renders. */
export const installSlowmo = (factor: number): void => {
    const realNow = performance.now.bind(performance);
    const origin = realNow();
    const slow = (time: number) => origin + (time - origin) / factor;

    performance.now = () => slow(realNow());

    const realFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => realFrame((time) => callback(slow(time)));

    const realTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, ms = 0, ...args: unknown[]) =>
        realTimeout(handler, ms * factor, ...args)) as typeof window.setTimeout;
    const realInterval = window.setInterval.bind(window);
    window.setInterval = ((handler: TimerHandler, ms = 0, ...args: unknown[]) =>
        realInterval(handler, ms * factor, ...args)) as typeof window.setInterval;

    // CSS animations and transitions, and Motion's own Web Animations, each
    // slowed as it appears.
    const rate = 1 / factor;
    const slowAnimations = () => {
        for (const animation of document.getAnimations()) {
            if (animation.playbackRate !== rate) animation.playbackRate = rate;
        }
        realFrame(slowAnimations);
    };
    realFrame(slowAnimations);

    console.warn(`slowmo: everything runs ${factor}× slower`);
};
