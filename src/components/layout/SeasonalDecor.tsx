import type { Season } from '../../utils/season';

/**
 * The site's Christmas and New Year's decorations, up while `currentSeason`
 * (utils/season) names one. Purely ornamental: hidden from assistive tech, never
 * in the way of a click, and still for anyone who prefers reduced motion. Drawn
 * in index.css under "Christmas"; New Year's is the same set recoloured, under
 * `.season-newyear`.
 */

/**
 * Snow falling at the top of the page, which scrolls away with it, and a warmer
 * light over the site backdrop, which stays. Both sit behind the page. For New
 * Year's the nearer snow turns to confetti.
 */
export const Snowfall = ({ season }: { season: Season }) => (
    <>
        <div className={`season-glow season-${season}`} aria-hidden="true" />
        <div className={`snowfall season-${season}`} aria-hidden="true">
            <div className="snow-layer snow-far" />
            <div className="snow-layer snow-mid" />
            <div className="snow-layer snow-near" />
        </div>
    </>
);

/** A string of lights hung from the bottom edge of its positioned parent. */
export const StringLights = ({ season }: { season: Season }) => (
    <div className={`string-lights season-${season}`} aria-hidden="true">
        <div className="string-lights-glow" />
        <div className="string-lights-glow string-lights-glow-alt" />
    </div>
);
