import React from 'react';
import { FrameImage } from '../../utils/frameSources';

/**
 * What the wash sits in.
 *
 * - `card`: a box with its own edges. The art runs to the box's right edge and
 *   top and bottom, and the box's corners clip it.
 * - `open`: an unboxed row on the log, separated from its neighbours by a
 *   hairline and nothing else. With no edge to clip against, the art fades out
 *   before every side, so it reads as light falling behind the row rather
 *   than as a picture with a missing frame.
 */
export type RowFrameWashVariant = 'card' | 'open';

interface RowFrameWashProps {
    /** The row's own art. Null renders nothing, which is the empty-poster case. */
    image: FrameImage | null;
    variant?: RowFrameWashVariant;
    /**
     * Run the art stronger at the right, and pull its fade in tighter so it is
     * gone sooner on the left. For a row whose text keeps to the left, as the
     * log's reviews do: the empty right side can carry more picture, and the
     * prose gets no more of it than before.
     */
    leanRight?: boolean;
    className?: string;
}

/**
 * How hard each kind of art has to be zoomed, where its focal point sits, and
 * how strong it runs in each setting.
 *
 * A row is a wide, short strip. A still is already that shape and needs almost
 * no zoom; a poster is portrait, so filling the strip means cropping to a band
 * across its middle — hence the harder scale and the higher focal point, which
 * lands on the artwork rather than the title block at the bottom.
 *
 * Posters run brighter and busier than scene stills, so the same opacity would
 * read as a louder wash rather than a matching one. An open row runs a step
 * quieter than a card: it has no fill of its own to sit the art on, so the same
 * opacity lands harder against the bare page. Written out rather than computed:
 * Tailwind can't see a class name it didn't find in the source.
 */
const FRAMING: Record<
    FrameImage['kind'],
    {
        scale: number;
        position: string;
        opacity: Record<RowFrameWashVariant, string>;
        /** The same, for `leanRight`: a step stronger, since its fade is tighter. */
        leanOpacity: Record<RowFrameWashVariant, string>;
    }
> = {
    still: {
        scale: 1.05,
        position: 'center 35%',
        opacity: {
            card: 'opacity-[0.17] group-hover:opacity-[0.29]',
            open: 'opacity-[0.15] group-hover:opacity-[0.26]',
        },
        leanOpacity: {
            card: 'opacity-[0.23] group-hover:opacity-[0.35]',
            open: 'opacity-[0.21] group-hover:opacity-[0.32]',
        },
    },
    poster: {
        scale: 1.35,
        position: 'center 28%',
        opacity: {
            card: 'opacity-[0.13] group-hover:opacity-[0.22]',
            open: 'opacity-[0.11] group-hover:opacity-[0.19]',
        },
        leanOpacity: {
            card: 'opacity-[0.18] group-hover:opacity-[0.27]',
            open: 'opacity-[0.16] group-hover:opacity-[0.24]',
        },
    },
};

/** A card's falloff: bright at its right edge, gone well before the text. */
const CARD_FADE =
    'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0) 100%)';

/**
 * A `leanRight` card's falloff: full strength across the right fifth, then a
 * steeper drop, so it is gone by the time it reaches the text.
 */
const CARD_FADE_LEAN =
    'linear-gradient(to left, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 20%, rgba(0,0,0,0.4) 55%, rgba(0,0,0,0) 90%)';

/**
 * An open row's falloff: one soft ellipse that reaches nothing at every edge of
 * the art. A linear fade leaves the art brightest at the right edge, which a
 * card's border justifies and an open row doesn't. There it reads as a picture
 * cut off at a line no one drew.
 *
 * Laid on a layer of its own rather than on the image, because the image is
 * scaled to frame it and drifts as it scrolls in, and a mask moves with its
 * element: on the image, the soft edges would be pushed past the clip.
 */
const OPEN_FADE =
    'radial-gradient(ellipse 48% 50% at 54% 50%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0) 100%)';

/**
 * A `leanRight` open row's falloff: the ellipse moved right and held at full
 * strength for longer, so the art sits mostly in the room the prose leaves.
 * Still short of nothing at the right edge, faint enough there not to read as a
 * cut.
 */
const OPEN_FADE_LEAN =
    'radial-gradient(ellipse 50% 50% at 66% 50%, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 25%, rgba(0,0,0,0.4) 60%, rgba(0,0,0,0) 100%)';

/** How much of the row the art covers, measured from the right. */
const WIDTH: Record<RowFrameWashVariant, string> = {
    card: 'w-3/5',
    // On a phone the prose runs the full width, so the art keeps to the right
    // half. Wider screens cap the prose at a reading measure, and the art
    // spreads into the room that leaves.
    open: 'w-1/2 sm:w-3/5',
};

/**
 * One film's art washed into the right edge of a row, fading out well before it
 * reaches the text.
 *
 * The card-level counterpart is {@link ./FilmFrameWash}, which stacks two frames
 * from a whole collection; a row is about one film, so this is one image and
 * nothing is randomized — a row re-rolling its crop mid-scroll would read as a
 * glitch. It brightens on hover along with the rest of the row.
 *
 * Pass `className="row-wash"` to have it fade in as the row scrolls into view,
 * where the browser supports scroll-driven animations (see index.css). That's
 * CSS alone, so no observer is involved, and a browser without it shows the wash
 * at rest.
 *
 * Positions itself absolutely and is inert, so it drops into any `relative`
 * container. A `card` also needs `overflow-hidden` on that container.
 */
const RowFrameWash: React.FC<RowFrameWashProps> = ({
    image,
    variant = 'card',
    leanRight = false,
    className = '',
}) => {
    if (!image) return null;
    const framing = FRAMING[image.kind];
    const { scale, position } = framing;
    const opacity = leanRight ? framing.leanOpacity : framing.opacity;
    const cardFade = leanRight ? CARD_FADE_LEAN : CARD_FADE;
    const openFade = leanRight ? OPEN_FADE_LEAN : OPEN_FADE;

    const img = (
        <img
            src={image.url}
            alt=""
            loading="lazy"
            decoding="async"
            className={`absolute inset-y-0 right-0 h-full ${
                variant === 'card' ? WIDTH.card : 'w-full'
            } object-cover transition-opacity duration-320 ${opacity[variant]}`}
            style={{
                objectPosition: position,
                transform: `scale(${scale})`,
                // A mask rather than a gradient overlay, for the reason given in
                // HeroCollageBackground: these rows have no fill of their own, so
                // paint on top would be a shade the page never uses.
                ...(variant === 'card' ? { WebkitMaskImage: cardFade, maskImage: cardFade } : {}),
            }}
            // A member's own link, and a poster URL from a film nobody vetted,
            // both go dead without warning. Hiding the element is enough — the
            // row is designed to look right without it.
            onError={(event) => {
                event.currentTarget.style.display = 'none';
            }}
        />
    );

    return (
        <div
            className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] ${className}`}
            aria-hidden="true"
        >
            {variant === 'card' ? (
                img
            ) : (
                <div
                    className={`absolute inset-y-0 right-0 overflow-hidden ${WIDTH.open}`}
                    style={{ WebkitMaskImage: openFade, maskImage: openFade }}
                >
                    {img}
                </div>
            )}
        </div>
    );
};

export default RowFrameWash;
