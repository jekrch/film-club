/**
 * Fetches and decodes an image ahead of showing it, resolving once it can be
 * drawn straight away, or once it has failed (whoever shows it handles that).
 *
 * An image put up undecoded is decoded as it's first drawn, which for a large
 * still is long enough to drop frames: right as a dissolve or a camera move
 * begins, where a hitch shows most. Where `decode` isn't available (older
 * browsers, the test environment) it resolves at once.
 */
export const decodeImage = (url: string, crossOrigin?: 'anonymous'): Promise<void> => {
    const img = new Image();
    img.decoding = 'async';
    // Asked for as it will be shown, or the browser fetches it a second time.
    if (crossOrigin) img.crossOrigin = crossOrigin;
    img.src = url;
    return typeof img.decode === 'function'
        ? img.decode().then(
              () => undefined,
              () => undefined
          )
        : Promise.resolve();
};
