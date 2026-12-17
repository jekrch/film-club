/**
 * The emoji picker's data and art, from two build-time packages.
 *
 * - `@twemoji/svg` is every Twemoji image (the art the site's reactions
 *   already use, CC-BY 4.0, credited on the About page). The build copies them
 *   to `/emoji/`, and the dev server serves them from `node_modules`.
 * - `emojibase-data` names, groups and tags every emoji, for the picker's
 *   categories and search.
 *
 * {@link buildEmojiData} joins the two, keeping only emoji Twemoji has art
 * for, so the picker never offers one that would draw as a broken image.
 *
 * Node built-ins only, like `liveData.ts`.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import type { EmojiData, EmojiEntry } from '../src/types/emoji.ts';

export type { EmojiData, EmojiEntry };

// Resolved from the project root rather than `import.meta.url`, which the
// test suite's CommonJS transform can't read. Vite runs from the root too.
const require = createRequire(join(process.cwd(), 'package.json'));

/** Where the Twemoji SVGs are. */
export const twemojiDir = (): string => dirname(require.resolve('@twemoji/svg/package.json'));

/** Twemoji's file name for an emoji. Mirrors `twemojiFile` in `src/components/responses/reactions.ts`. */
export const twemojiFile = (emoji: string): string => {
    const points = Array.from(emoji, (char) => char.codePointAt(0)!.toString(16));
    const named = emoji.includes('‍') ? points : points.filter((cp) => cp !== 'fe0f');
    return `${named.join('-')}.svg`;
};

/** The picker's categories, in order. Emojibase group 2 (skin tone swatches) is left out. */
export const EMOJI_GROUPS = [
    { id: 0, key: 'smileys', label: 'Smileys & emotion' },
    { id: 1, key: 'people', label: 'People & body' },
    { id: 3, key: 'nature', label: 'Animals & nature' },
    { id: 4, key: 'food', label: 'Food & drink' },
    { id: 5, key: 'travel', label: 'Travel & places' },
    { id: 6, key: 'activities', label: 'Activities' },
    { id: 7, key: 'objects', label: 'Objects' },
    { id: 8, key: 'symbols', label: 'Symbols' },
    { id: 9, key: 'flags', label: 'Flags' },
] as const;

interface EmojibaseEntry {
    emoji: string;
    label: string;
    group?: number;
    order?: number;
    tags?: string[];
    skins?: { emoji: string; tone?: number | number[] }[];
}

/** Joins emojibase's names to Twemoji's art. */
export function buildEmojiData(
    entries: EmojibaseEntry[],
    hasArt: (emoji: string) => boolean
): EmojiData {
    return {
        groups: EMOJI_GROUPS.map(({ id, key, label }) => ({
            key,
            label,
            emojis: entries
                .filter((entry) => entry.group === id && hasArt(entry.emoji))
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                .map((entry): EmojiEntry => {
                    const tags = (entry.tags ?? []).join(' ');
                    const skins = (entry.skins ?? [])
                        .filter((skin) => typeof skin.tone === 'number')
                        .sort((a, b) => (a.tone as number) - (b.tone as number))
                        .map((skin) => skin.emoji);
                    return skins.length === 5 && skins.every(hasArt)
                        ? [entry.emoji, entry.label, tags, skins]
                        : [entry.emoji, entry.label, tags];
                }),
        })),
    };
}

/** The picker's data, from the installed packages. */
export function emojiDataFromPackages(): EmojiData {
    const dataPath = require.resolve('emojibase-data/en/data.json');
    const entries = JSON.parse(readFileSync(dataPath, 'utf8')) as EmojibaseEntry[];
    const files = new Set(readdirSync(twemojiDir()).filter((name) => name.endsWith('.svg')));
    return buildEmojiData(entries, (emoji) => files.has(twemojiFile(emoji)));
}

/** One Twemoji file's bytes, or undefined when the name isn't one. */
export function readTwemoji(name: string): Buffer | undefined {
    if (!/^[0-9a-f]+(?:-[0-9a-f]+)*\.svg$/.test(name)) return undefined;
    const path = join(twemojiDir(), name);
    return existsSync(path) ? readFileSync(path) : undefined;
}

/** Every Twemoji file name. */
export const twemojiFiles = (): string[] =>
    readdirSync(twemojiDir()).filter((name) => /^[0-9a-f-]+\.svg$/.test(name));
