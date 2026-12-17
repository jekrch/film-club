import { buildEmojiData, twemojiFile } from './emojiData';

describe('buildEmojiData', () => {
    const entries = [
        { emoji: '😂', label: 'face with tears of joy', group: 0, order: 2, tags: ['laugh'] },
        { emoji: '😀', label: 'grinning face', group: 0, order: 1, tags: ['smile'] },
        { emoji: '🫨', label: 'shaking face', group: 0, order: 3 },
        {
            emoji: '👋',
            label: 'waving hand',
            group: 1,
            order: 1,
            skins: [1, 2, 3, 4, 5].map((tone) => ({
                emoji: `👋${String.fromCodePoint(0x1f3fa + tone)}`,
                tone,
            })),
        },
        { emoji: '🏻', label: 'light skin tone', group: 2, order: 1 },
    ];
    const art = new Set(['😂', '😀', '👋', ...entries[3].skins!.map((s) => s.emoji)]);
    const data = buildEmojiData(entries, (emoji) => art.has(emoji));

    it('orders each category and keeps only emoji Twemoji draws', () => {
        expect(data.groups[0].emojis.map((e) => e[0])).toEqual(['😀', '😂']);
    });

    it('keeps search words and skin tones', () => {
        expect(data.groups[0].emojis[1][2]).toBe('laugh');
        expect(data.groups[1].emojis[0][3]).toHaveLength(5);
    });

    it('leaves out the skin tone swatches as a category', () => {
        expect(data.groups.map((g) => g.key)).not.toContain('component');
        expect(data.groups.flatMap((g) => g.emojis).map((e) => e[0])).not.toContain('🏻');
    });

    it('names files the way Twemoji does', () => {
        expect(twemojiFile('❤️')).toBe('2764.svg');
        expect(twemojiFile('👩🏽‍🚀')).toBe('1f469-1f3fd-200d-1f680.svg');
    });
});
