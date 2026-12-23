/**
 * The site's Christmas decorations, up while `isChristmasSeason` (utils/season)
 * holds. Purely ornamental: hidden from assistive tech, never in the way of a
 * click, and still for anyone who prefers reduced motion. Drawn in index.css
 * under "Christmas".
 */

/**
 * Snow falling at the top of the page, which scrolls away with it, and a warmer
 * light over the site backdrop, which stays. Both sit behind the page.
 */
export const Snowfall = () => (
    <>
        <div className="christmas-glow" aria-hidden="true" />
        <div className="snowfall" aria-hidden="true">
            <div className="snow-layer snow-far" />
            <div className="snow-layer snow-mid" />
            <div className="snow-layer snow-near" />
        </div>
    </>
);

/** A string of lights hung from the bottom edge of its positioned parent. */
export const StringLights = () => (
    <div className="string-lights" aria-hidden="true">
        <div className="string-lights-glow" />
        <div className="string-lights-glow string-lights-glow-alt" />
    </div>
);
