import type { EmojiData } from '../types/emoji';

let dataRequest: Promise<EmojiData> | null = null;

/**
 * Every emoji the picker offers, in its groups. A chunk of its own, fetched
 * the first time something needs it: the picker in the tray, or the react
 * bar the browser extension draws over a linked film.
 */
export const loadEmojiData = (): Promise<EmojiData> => {
    dataRequest ??= import('virtual:emoji-data').then((module) => module.default);
    return dataRequest;
};
