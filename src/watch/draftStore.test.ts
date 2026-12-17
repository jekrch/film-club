import { RECENTS_KEPT, newDraft, parseDraft, toggleFavourite, withRecents } from './draftStore';

describe('picker memory', () => {
    it('puts what was just used at the front of the recents, once each', () => {
        expect(withRecents(['🔥', '😂'], ['😮', '😂'])).toEqual(['😂', '😮', '🔥']);
    });

    it('keeps a bounded number of recents', () => {
        const many = Array.from({ length: 40 }, (_, i) => String.fromCodePoint(0x1f600 + i));
        expect(withRecents([], many)).toHaveLength(RECENTS_KEPT);
    });

    it('stars and unstars', () => {
        expect(toggleFavourite(['😂'], '🔥')).toEqual(['😂', '🔥']);
        expect(toggleFavourite(['😂', '🔥'], '😂')).toEqual(['🔥']);
    });
});

describe('parseDraft', () => {
    const base = newDraft('Jacob', 'tt0058898', 'Alphaville');

    it('keeps a current draft as it is, undo history and all', () => {
        const draft = {
            ...base,
            history: {
                cues: [
                    {
                        id: 'aaaaaa',
                        t: 1,
                        parts: ['😂'],
                        text: null,
                        createdAt: 'x',
                        editedAt: null,
                    },
                ],
                undo: [{ type: 'add' }],
                redo: [],
            },
        };
        expect(parseDraft(draft)).toBe(draft);
    });

    it('upgrades an old draft and starts its undo history afresh', () => {
        const old = {
            ...base,
            history: {
                cues: [
                    {
                        id: 'aaaaaa',
                        t: 1,
                        reaction: 'fire',
                        image: null,
                        text: null,
                        createdAt: 'x',
                        editedAt: null,
                    },
                ],
                undo: [{ type: 'add' }],
                redo: [],
            },
        };
        const parsed = parseDraft(old)!;
        expect(parsed.history.cues[0].parts).toEqual(['🔥']);
        expect(parsed.history.undo).toEqual([]);
    });
});
