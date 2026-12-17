/**
 * Turning a picked file into a custom reaction the worker will commit.
 *
 * A reaction is drawn at emoji size, so a still image is resized to
 * {@link REACTION_MAX_DIMENSION} and re-encoded, as WebP where the browser can
 * encode it and PNG otherwise, both of which keep transparency. A GIF is sent
 * untouched, because a canvas would keep only its first frame; so is anything
 * already small, which keeps an animated WebP or PNG animated.
 *
 * The worker checks everything again (`validateCustomReactionUpload`).
 */

import { base64ByteLength, fitWithin, splitDataUrl } from '../utils/imageUpload';
import { WATCH_LIMITS } from '../types/watchAlong';

export const REACTION_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const REACTION_ACCEPT = REACTION_TYPES.join(',');

/** Longest edge of a resized still. Drawn at 32–48px; this covers a 3× screen. */
export const REACTION_MAX_DIMENSION = 160;

/** Files this small go as they are. */
const PASS_THROUGH_BYTES = 256 * 1024;

/** Not worth decoding on a phone. */
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

export interface PreparedReaction {
    contentType: string;
    data: string;
    previewUrl: string;
    bytes: number;
}

/** Why this file can't be a reaction, or null when it can. */
export function describeReactionProblem(file: { type: string; size: number }): string | null {
    if (!(REACTION_TYPES as readonly string[]).includes(file.type)) {
        return 'That has to be a PNG, JPEG, WebP, or GIF.';
    }
    if (file.type === 'image/gif' && file.size > WATCH_LIMITS.reactionBytes) {
        return `GIFs can be ${WATCH_LIMITS.reactionBytes / 1024 / 1024} MB at most. Try a shorter or smaller one.`;
    }
    if (file.size > MAX_SOURCE_BYTES) return 'That file is too large to use.';
    return null;
}

const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("That file couldn't be read."));
        reader.readAsDataURL(file);
    });

const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () =>
            reject(new Error("That image couldn't be read. Try a different file."));
        image.src = src;
    });

export async function prepareReactionUpload(file: File): Promise<PreparedReaction> {
    const problem = describeReactionProblem(file);
    if (problem) throw new Error(problem);

    const original = await readAsDataUrl(file);
    if (file.type === 'image/gif' || file.size <= PASS_THROUGH_BYTES) {
        const split = splitDataUrl(original);
        if (!split) throw new Error("That file couldn't be read.");
        return {
            contentType: file.type,
            data: split.data,
            previewUrl: original,
            bytes: base64ByteLength(split.data),
        };
    }

    const image = await loadImage(original);
    const { width, height } = fitWithin(
        image.naturalWidth || image.width,
        image.naturalHeight || image.height,
        REACTION_MAX_DIMENSION
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error("This browser couldn't process that image.");
    context.drawImage(image, 0, 0, width, height);

    // A browser that can't encode WebP hands back a PNG instead, which the
    // prefix says.
    let previewUrl = canvas.toDataURL('image/webp', 0.9);
    if (!previewUrl.startsWith('data:image/webp')) previewUrl = canvas.toDataURL('image/png');
    const split = splitDataUrl(previewUrl);
    if (!split) throw new Error("This browser couldn't process that image.");

    const bytes = base64ByteLength(split.data);
    if (bytes > WATCH_LIMITS.reactionBytes)
        throw new Error('That image is still too large after resizing.');
    return { contentType: split.contentType, data: split.data, previewUrl, bytes };
}
