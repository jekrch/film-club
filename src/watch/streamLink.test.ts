import type { WatchCue } from '../types/watchAlong';
import type { FeedItem } from './cues';
import { minFilmDuration, overlayCuesFrom } from './streamLink';

const cue = (over: Partial<WatchCue>): WatchCue => ({
    id: 'abcdef',
    t: 10,
    parts: [],
    text: null,
    createdAt: '2026-12-17T20:00:00Z',
    editedAt: null,
    ...over,
});

const item = (over: Partial<FeedItem> & { cue: WatchCue }): FeedItem => ({
    key: `k-${over.cue.id}`,
    at: over.cue.t,
    members: ['Andy'],
    own: false,
    ...over,
});

describe('overlayCuesFrom', () => {
    it('includes the viewer’s own reactions, marked and named "You"', () => {
        const feed = [
            item({ cue: cue({ id: 'mine01', parts: ['😂'] }), own: true, members: ['Jacob'] }),
            item({ cue: cue({ id: 'club01', parts: ['🔥'] }) }),
        ];
        const out = overlayCuesFrom(feed, []);
        expect(out.map((c) => [c.key, c.own, c.name])).toEqual([
            ['k-mine01', true, 'You'],
            ['k-club01', false, 'Andy'],
        ]);
    });

    it('makes every address absolute on this site', () => {
        const [out] = overlayCuesFrom(
            [
                item({
                    at: 42,
                    cue: cue({
                        parts: ['🔥', '/images/reactions/abc.png'],
                        text: 'look',
                        count: 3,
                    }),
                }),
            ],
            [
                {
                    id: 'abc',
                    owner: 'Andy',
                    label: 'Side-eye',
                    image: '/images/reactions/abc.png',
                    createdAt: '2026-12-17T20:00:00Z',
                },
            ]
        );
        const origin = window.location.origin;
        expect(out.at).toBe(42);
        expect(out.name).toBe('Andy');
        expect(out.count).toBe(3);
        expect(out.text).toBe('look');
        expect(out.avatar.startsWith(`${origin}/`)).toBe(true);
        expect(out.parts).toEqual([
            { src: `${origin}/emoji/1f525.svg`, alt: '🔥' },
            { src: `${origin}/images/reactions/abc.png`, alt: 'Side-eye' },
        ]);
        expect(out.tint).toMatch(/^\d{1,3}, \d{1,3}, \d{1,3}$/);
    });

    it('names everyone on a grouped line', () => {
        const [out] = overlayCuesFrom(
            [item({ members: ['Andy', 'Gabe'], cue: cue({ parts: ['👏'] }) })],
            []
        );
        expect(out.name).toBe('Andy, Gabe');
        expect(out.count).toBe(1);
    });
});

describe('minFilmDuration', () => {
    it('is most of the runtime for a short film', () => {
        expect(minFilmDuration(10 * 60)).toBe(7 * 60);
    });

    it('never asks for more than 20 minutes, so a trailer is all it rules out', () => {
        expect(minFilmDuration(2 * 3600)).toBe(20 * 60);
    });

    it('falls back to 20 minutes when the runtime is unknown', () => {
        expect(minFilmDuration(null)).toBe(20 * 60);
        expect(minFilmDuration(0)).toBe(20 * 60);
    });
});
