import { decodeImage } from '../../utils/decodeImage';
import { imageAtWidth, isImageSource } from '../../utils/imageUrl';
import type { StorySlide } from './Story';

/**
 * An image a slide will show, to have ready before it does. `cors` for one the
 * slide loads asking for CORS, so the same cached copy serves both.
 */
export type SlideImage = string | { url: string; cors: true };

/** Frames a reel needs to fill a screen, about. */
const REEL_FRAMES = 8;
/** Stills behind a slide: the one it opens on and the one it dissolves to. */
const STILLS = 2;

/** Everything of a slide's worth having decoded as it arrives, once each. */
export const imagesOf = ({ stills, reel, images }: StorySlide): SlideImage[] => {
    const all: SlideImage[] = [
        ...(stills?.filter(Boolean).slice(0, STILLS) ?? []),
        ...(images ?? []),
        // Asked for at the size the reel shows them (see FilmReel).
        ...(reel?.slice(0, REEL_FRAMES).map((url) => imageAtWidth(url, 300)) ?? []),
    ];
    const seen = new Map<string, SlideImage>();
    for (const image of all) {
        const url = typeof image === 'string' ? image : image.url;
        if (isImageSource(url) && !seen.has(url)) seen.set(url, image);
    }
    return [...seen.values()];
};

/** Fetches and decodes a slide's images ahead of it. */
export const preloadSlide = (slide: StorySlide): void => {
    for (const image of imagesOf(slide)) {
        if (typeof image === 'string') void decodeImage(image);
        else void decodeImage(image.url, 'anonymous');
    }
};
