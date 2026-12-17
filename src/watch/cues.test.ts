import type { WatchCue, WatchTrack } from '../types/watchAlong';
import {
    addCueOp,
    alignTime,
    arrivedCount,
    buildFeed,
    densityBuckets,
    editCueOp,
    emptyHistory,
    newCueId,
    normalizeCue,
    normalizeCues,
    perform,
    redo,
    retimeOp,
    undo,
} from './cues';

const NOW = '2026-12-16T20:00:00Z';

const cue = (id: string, t: number, over: Partial<WatchCue> = {}): WatchCue => ({
    id,
    t,
    parts: ['😂'],
    text: null,
    createdAt: `2026-12-16T19:00:${String(Math.floor(t) % 60).padStart(2, '0')}Z`,
    editedAt: null,
    ...over,
});

describe('undo and redo', () => {
    it('takes back an add, and puts it back', () => {
        let history = emptyHistory();
        history = perform(
            history,
            addCueOp(history.cues, { t: 5, parts: ['🔥'], text: null }, NOW)
        );
        expect(history.cues).toHaveLength(1);
        history = undo(history);
        expect(history.cues).toHaveLength(0);
        history = redo(history);
        expect(history.cues).toHaveLength(1);
        expect(history.cues[0].parts).toEqual(['🔥']);
    });

    it('forgets the redo stack once something new happens', () => {
        let history = perform(emptyHistory(), { type: 'add', cue: cue('aaaaaa', 1) });
        history = undo(history);
        history = perform(history, { type: 'add', cue: cue('bbbbbb', 2) });
        expect(history.redo).toHaveLength(0);
        expect(redo(history)).toBe(history);
    });

    it('restores an edit exactly', () => {
        const original = cue('aaaaaa', 10, { text: 'first' });
        let history = emptyHistory([original]);
        history = perform(history, editCueOp(original, { text: 'second', t: 12.34 }, NOW));
        expect(history.cues[0]).toMatchObject({ text: 'second', t: 12.3, editedAt: NOW });
        expect(undo(history).cues[0]).toEqual(original);
    });
});

describe('addCueOp', () => {
    it('folds a repeated tap of the same reaction into a count', () => {
        let history = emptyHistory();
        const tap = (t: number) => {
            history = perform(
                history,
                addCueOp(history.cues, { t, parts: ['😂'], text: null }, NOW)
            );
        };
        tap(10);
        tap(11);
        tap(14.5);
        expect(history.cues).toHaveLength(1);
        expect(history.cues[0].count).toBe(3);
        tap(30);
        expect(history.cues).toHaveLength(2);
    });

    it('never folds a cue with words', () => {
        const existing = cue('aaaaaa', 10);
        const op = addCueOp([existing], { t: 11, parts: ['😂'], text: 'ha' }, NOW);
        expect(op.type).toBe('add');
    });

    it('folds only an identical combination', () => {
        const existing = cue('aaaaaa', 10, { parts: ['😂', '🔥'] });
        expect(addCueOp([existing], { t: 11, parts: ['😂', '🔥'], text: null }, NOW).type).toBe(
            'update'
        );
        expect(addCueOp([existing], { t: 11, parts: ['😂'], text: null }, NOW).type).toBe('add');
    });

    it('makes ids the worker accepts', () => {
        expect(newCueId()).toMatch(/^[a-z0-9]{6,16}$/);
    });
});

describe('retimeOp', () => {
    const cues = [cue('aaaaaa', 10), cue('bbbbbb', 100), cue('cccccc', 200)];

    it('moves one cue', () => {
        const history = perform(emptyHistory(cues), retimeOp(cues, cues[1], 90, false));
        expect(history.cues.map((c) => c.t)).toEqual([10, 90, 200]);
    });

    it('ripples every later cue by the same amount, as one undo', () => {
        const history = perform(emptyHistory(cues), retimeOp(cues, cues[1], 70, true));
        expect(history.cues.map((c) => c.t)).toEqual([10, 70, 170]);
        expect(undo(history).cues.map((c) => c.t)).toEqual([10, 100, 200]);
    });
});

describe('the feed', () => {
    const track = (
        member: string,
        cues: WatchCue[],
        startMark: number | null = null
    ): WatchTrack => ({
        imdbID: 'tt0000001',
        member,
        startMark,
        source: { kind: 'other', label: null, edition: null },
        note: null,
        cues,
        publishedAt: NOW,
        updatedAt: NOW,
    });

    it("lines another copy up by both start marks and the viewer's offset", () => {
        expect(alignTime(100, { trackStart: 24, viewerStart: 0, offset: 0 })).toBe(76);
        expect(alignTime(100, { trackStart: null, viewerStart: 10, offset: -2 })).toBe(108);
    });

    it('groups matching bare reactions from different members, never text', () => {
        const feed = buildFeed(null, [
            {
                track: track('Gabe', [cue('aaaaaa', 50)]),
                alignment: { trackStart: null, viewerStart: null, offset: 0 },
            },
            {
                track: track('Andy', [cue('bbbbbb', 52), cue('cccccc', 53, { text: 'lol' })]),
                alignment: { trackStart: null, viewerStart: null, offset: 0 },
            },
        ]);
        expect(feed.map((item) => item.members)).toEqual([['Gabe', 'Andy'], ['Andy']]);
    });

    it("keeps the viewer's own cues separate and editable", () => {
        const feed = buildFeed({ member: 'Jacob', cues: [cue('aaaaaa', 50)] }, [
            {
                track: track('Gabe', [cue('bbbbbb', 50)]),
                alignment: { trackStart: null, viewerStart: null, offset: 0 },
            },
        ]);
        expect(feed).toHaveLength(2);
        expect(feed.filter((item) => item.own)).toHaveLength(1);
    });

    it('shows only what has happened by now', () => {
        const feed = buildFeed(
            { member: 'Jacob', cues: [cue('aaaaaa', 5), cue('bbbbbb', 10), cue('cccccc', 20)] },
            []
        );
        expect(arrivedCount(feed, 0)).toBe(0);
        expect(arrivedCount(feed, 10)).toBe(2);
        expect(arrivedCount(feed, 999)).toBe(3);
    });

    it('buckets the film for the density strip', () => {
        const feed = buildFeed({ member: 'Jacob', cues: [cue('aaaaaa', 5, { count: 3 })] }, [
            {
                track: track('Gabe', [cue('bbbbbb', 95)]),
                alignment: { trackStart: null, viewerStart: null, offset: 0 },
            },
        ]);
        expect(densityBuckets(feed, 100, 10)).toEqual([
            { own: 3, club: 0 },
            ...Array.from({ length: 8 }, () => ({ own: 0, club: 0 })),
            { own: 0, club: 1 },
        ]);
    });
});

describe('normalizeCue', () => {
    it('hands back a current cue untouched', () => {
        const current = cue('aaaaaa', 5, { parts: ['🔥', '😂'] });
        expect(normalizeCue(current)).toBe(current);
    });

    it('upgrades a cue saved before reactions held several emoji', () => {
        const old = {
            id: 'aaaaaa',
            t: 5,
            reaction: 'laugh',
            image: null,
            text: 'ha',
            createdAt: NOW,
            editedAt: null,
            count: 2,
        };
        expect(normalizeCue(old)).toEqual({
            id: 'aaaaaa',
            t: 5,
            parts: ['😂'],
            text: 'ha',
            createdAt: NOW,
            editedAt: null,
            count: 2,
        });
        const upload = {
            id: 'bbbbbb',
            t: 6,
            reaction: null,
            image: '/images/reactions/jacob-0123456789.gif',
            text: null,
            createdAt: NOW,
            editedAt: null,
        };
        expect(normalizeCue(upload)?.parts).toEqual(['/images/reactions/jacob-0123456789.gif']);
    });

    it('drops what it cannot read', () => {
        expect(
            normalizeCues([
                null,
                { id: 'x' },
                { id: 'cccccc', t: 1, reaction: null, image: null, text: null },
            ])
        ).toEqual([]);
    });
});
