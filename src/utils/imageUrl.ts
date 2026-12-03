/**
 * The one rule for a member-supplied artwork URL, shared by every editor that
 * offers the field.
 *
 * A member may point a list entry or a watch-log entry at their own image —
 * usually a frame they like better than the poster OMDB happens to have, and the
 * only way a film the club never watched gets scene art at all (the summary
 * cache is deliberately thin; see the note in `types/list.ts`). Nothing fetches
 * or proxies it: the URL is stored verbatim and handed to an `<img>`, so the
 * rules here are about what a browser on this site can actually render.
 *
 * The worker validates again on save with the same rules — `validateImageUrl` in
 * `worker/src/validate.ts`, duplicated rather than imported for the reason given
 * at the top of `worker/src/types.ts`. This copy exists so a typo is caught
 * while the member is still looking at the field.
 */

/** Matches the worker's cap. Long enough for a TMDb or Wikimedia URL. */
export const IMAGE_URL_LIMIT = 500;

export type ImageUrlResult = { value: string | null } | { error: string };

/**
 * Normalizes a typed URL to what gets stored, or explains why it can't be.
 *
 * `https` only: the site is served over HTTPS, and an `http` image is blocked as
 * mixed content — it would store cleanly and then render as nothing at all,
 * which is the most confusing outcome available. Blank collapses to `null` so a
 * cleared field and one never filled in store the same value.
 */
export function parseImageUrl(raw: string | null | undefined): ImageUrlResult {
    const trimmed = (raw ?? '').trim();
    if (trimmed === '') return { value: null };
    if (trimmed.length > IMAGE_URL_LIMIT) {
        return {
            error: `That URL is ${trimmed.length} characters; the limit is ${IMAGE_URL_LIMIT}.`,
        };
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { error: 'That image link needs to be a full URL, starting with https://.' };
    }
    if (parsed.protocol !== 'https:') {
        return {
            error: 'Image links must start with https:// — anything else is blocked in the browser.',
        };
    }

    return { value: trimmed };
}

/**
 * Whether `url` is a path into the site's own `public/` (`/images/andy.jpg`).
 * It has to be site-absolute and single-slashed: `//host/x` is a
 * protocol-relative URL to another origin wearing a path's clothes.
 */
export const isSiteImagePath = (url: string): boolean =>
    url.startsWith('/') && !url.startsWith('//') && !url.includes('..');

/**
 * Whether a stored image value is something an `<img>` on this site can load:
 * a full URL, or a path into the site's own `public/images`. Stills are kept
 * there when the only copies online are too small to fill a screen.
 */
export const isImageSource = (url: string | null | undefined): url is string =>
    !!url && (url.startsWith('http') || isSiteImagePath(url));

/**
 * The same rule for a field whose stored value may also be a path into the
 * site's `public/images`: a member's avatar, and a club film's cover and
 * background.
 *
 * That exception exists because those values are stored that way
 * (`/images/andy.jpg`, `/images/films/<id>-backdrop.jpg`), and a field that
 * refused its own current value would fail the first time someone edited the
 * field next to it.
 *
 * Mirrors `validateProfileImage` in `worker/src/validate.ts`, which is the copy
 * that is actually trusted. The worker's film fields still take `https` only,
 * which is fine while the form sends just the fields that changed.
 */
export function parseSiteImageUrl(raw: string | null | undefined): ImageUrlResult {
    const trimmed = (raw ?? '').trim();
    if (trimmed.startsWith('/')) {
        if (trimmed.length > IMAGE_URL_LIMIT) {
            return {
                error: `That path is ${trimmed.length} characters; the limit is ${IMAGE_URL_LIMIT}.`,
            };
        }
        if (!isSiteImagePath(trimmed)) {
            return { error: 'A site image path looks like /images/andy.jpg.' };
        }
        return { value: trimmed };
    }
    return parseImageUrl(trimmed);
}

/** Widths an image can be asked for at with {@link imageAtWidth}: ones TMDb serves for any of its images. */
export type ImageWidth = 300 | 500 | 780;

/**
 * The same image asked for at about `width` pixels across, where its host can
 * serve one: TMDb at that standard size, an Amazon (IMDb) poster at that
 * width. Anything else comes back as it is.
 *
 * Most stills are stored at TMDb's 1280. A wall tile or a reel frame shows one
 * a fifth of that wide or less, and a browser shrinking an image that far
 * while it moves samples it coarsely, so it shimmers and looks pixelated, and
 * a hundred of them decoded at full size crowd the graphics memory until the
 * page stutters. Asking for the size it's shown at fixes both.
 */
export const imageAtWidth = (url: string, width: ImageWidth): string =>
    url
        .replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w\d+|original)\//, `$1w${width}/`)
        .replace(
            /^(https:\/\/m\.media-amazon\.com\/images\/.+\._V1_)SX\d+(\.jpg)$/,
            `$1SX${width}$2`
        );
