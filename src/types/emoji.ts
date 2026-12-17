/**
 * The emoji picker's data, generated at build time from Twemoji and emojibase
 * (`scripts/emojiData.ts`) and loaded as `virtual:emoji-data`.
 */

/**
 * One emoji: the character, its name, its search words joined by spaces, and
 * its five skin tone variants (light to dark) when it has them.
 */
export type EmojiEntry = [emoji: string, label: string, tags: string, skins?: string[]];

export interface EmojiData {
    groups: { key: string; label: string; emojis: EmojiEntry[] }[];
}
