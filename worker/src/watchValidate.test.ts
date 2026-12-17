/**
 * The watch-along trust boundary. Run by the site's jest suite, like
 * `validate.test.ts`.
 */

import { HttpError } from './errors';
import {
    REACTION_IMAGE_PATTERN,
    WATCH_LIMITS,
    validateCue,
    validateCustomReactionUpload,
    validateDraft,
    validatePrefs,
    validateTrackInput,
} from './watchValidate';

const NOW = '2026-12-16T20:00:00Z';

const cue = (over: Record<string, unknown> = {}) => ({
    id: 'abc123',
    t: 61.234,
    parts: ['😂'],
    text: null,
    createdAt: '2026-12-16T19:00:00Z',
    editedAt: null,
    ...over,
});

const rejects = (fn: () => unknown, pattern: RegExp) => {
    let caught: unknown;
    try {
        fn();
    } catch (error) {
        caught = error;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).status).toBe(400);
    expect((caught as HttpError).message).toMatch(pattern);
};

describe('validateCue', () => {
    it('keeps the named fields, rounds time to a tenth, and drops anything else', () => {
        expect(validateCue({ ...cue(), extra: 'x' }, 0, NOW)).toEqual({
            id: 'abc123',
            t: 61.2,
            parts: ['😂'],
            text: null,
            createdAt: '2026-12-16T19:00:00Z',
            editedAt: null,
        });
    });

    it('needs an emoji, a picture, or words', () => {
        rejects(() => validateCue(cue({ parts: [], text: '   ' }), 0, NOW), /needs an emoji/);
        expect(validateCue(cue({ parts: [], text: 'hm' }), 0, NOW).parts).toEqual([]);
    });

    it('takes several parts, any emoji, in order', () => {
        const parts = ['😂', '👍🏽', '👩🏽‍🚀', '🇫🇷', '1️⃣', '❤️', '🏴󠁧󠁢󠁳󠁣󠁴󠁿'];
        expect(validateCue(cue({ parts }), 0, NOW).parts).toEqual(parts);
    });

    it('refuses text, digits, and markup passed off as emoji', () => {
        for (const bad of ['lol', '1', '#', '<img>', '😂 ', 'a😂', '😂'.repeat(20)]) {
            rejects(() => validateCue(cue({ parts: [bad] }), 0, NOW), /emoji/);
        }
    });

    it('caps how many parts one reaction holds', () => {
        rejects(() => validateCue(cue({ parts: Array(13).fill('🔥') }), 0, NOW), /at most/);
    });

    it('accepts only an uploaded reaction path as a picture', () => {
        const ok = '/images/reactions/jacob-0123456789.gif';
        expect(validateCue(cue({ parts: [ok, '😂'] }), 0, NOW).parts).toEqual([ok, '😂']);
        for (const bad of [
            'https://evil.example/x.gif',
            '/images/reactions/../members/x.gif',
            '/images/reactions/jacob-0123456789.svg',
            '//evil.example/images/reactions/jacob-0123456789.gif',
        ]) {
            expect(REACTION_IMAGE_PATTERN.test(bad)).toBe(false);
            rejects(() => validateCue(cue({ parts: [bad] }), 0, NOW), /emoji or an uploaded/);
        }
    });

    it('refuses times outside the film', () => {
        rejects(() => validateCue(cue({ t: -1 }), 0, NOW), /between/);
        rejects(() => validateCue(cue({ t: WATCH_LIMITS.maxTime + 1 }), 0, NOW), /between/);
        rejects(() => validateCue(cue({ t: '12' }), 0, NOW), /number/);
    });

    it('keeps a repeat count of two or more, and drops one', () => {
        expect(validateCue(cue({ count: 3 }), 0, NOW).count).toBe(3);
        expect(validateCue(cue({ count: 1 }), 0, NOW)).not.toHaveProperty('count');
        rejects(() => validateCue(cue({ count: 2.5 }), 0, NOW), /count/);
        rejects(() => validateCue(cue({ count: 1000 }), 0, NOW), /count/);
    });

    it('stamps a missing or unreadable creation time with now', () => {
        expect(validateCue(cue({ createdAt: 'yesterday-ish' }), 0, NOW).createdAt).toBe(NOW);
    });

    it('refuses a malformed id', () => {
        rejects(() => validateCue(cue({ id: 'Has Spaces' }), 0, NOW), /id/);
    });
});

describe('validateTrackInput', () => {
    it('sorts cues into film order and defaults the source', () => {
        const track = validateTrackInput(
            { cues: [cue({ id: 'later1', t: 90 }), cue({ id: 'early1', t: 5 })], startMark: 24.06 },
            NOW
        );
        expect(track.cues.map((c) => c.id)).toEqual(['early1', 'later1']);
        expect(track.startMark).toBe(24.1);
        expect(track.source).toEqual({ kind: 'other', label: null, edition: null });
        expect(track.note).toBeNull();
    });

    it('leaves the start mark unset when the member skipped it', () => {
        expect(validateTrackInput({ cues: [cue()] }, NOW).startMark).toBeNull();
    });

    it('reads the source, and files an unknown kind as other', () => {
        expect(
            validateTrackInput(
                { cues: [cue()], source: { kind: 'criterion-channel', edition: ' 4K ' } },
                NOW
            ).source
        ).toEqual({ kind: 'criterion-channel', label: null, edition: '4K' });
        expect(
            validateTrackInput({ cues: [cue()], source: { kind: 'vhs' } }, NOW).source.kind
        ).toBe('other');
    });

    it('refuses an empty track, duplicate ids, and too many cues', () => {
        rejects(() => validateTrackInput({ cues: [] }, NOW), /at least one/);
        rejects(() => validateTrackInput({ cues: [cue(), cue()] }, NOW), /twice/);
        const many = Array.from({ length: WATCH_LIMITS.cues + 1 }, (_, i) =>
            cue({ id: `c${String(i).padStart(6, '0')}` })
        );
        rejects(() => validateTrackInput({ cues: many }, NOW), /exceeds/);
    });
});

describe('validateDraft', () => {
    it('reads the metadata the draft list shows', () => {
        expect(validateDraft({ v: 1, updatedAt: NOW, cues: [1, 2, 3] })).toEqual({
            updatedAt: NOW,
            cues: 3,
        });
        rejects(() => validateDraft([]), /object/);
    });
});

describe('validateCustomReactionUpload', () => {
    it('takes a GIF, and picks the extension itself', () => {
        const upload = validateCustomReactionUpload({
            contentType: 'image/gif',
            data: 'R0lGODlhAQABAAAAACw=',
            label: ' Greg nodding ',
        });
        expect(upload.extension).toBe('gif');
        expect(upload.label).toBe('Greg nodding');
    });

    it('names an unlabelled upload', () => {
        expect(validateCustomReactionUpload({ contentType: 'image/png', data: 'AAAA' }).label).toBe(
            'Custom reaction'
        );
    });

    it('refuses other types, bad base64, and oversized files', () => {
        rejects(
            () => validateCustomReactionUpload({ contentType: 'image/svg+xml', data: 'AAAA' }),
            /contentType/
        );
        rejects(
            () => validateCustomReactionUpload({ contentType: 'image/png', data: 'not base64!' }),
            /base64/
        );
        const big = 'A'.repeat(Math.ceil((WATCH_LIMITS.reactionBytes + 3) / 3) * 4);
        rejects(
            () => validateCustomReactionUpload({ contentType: 'image/png', data: big }),
            /exceeds/
        );
    });
});

describe('validatePrefs', () => {
    it('keeps valid favourites once each, and the skin tone', () => {
        expect(validatePrefs({ favourites: ['😂', '😂', '🔥'], skinTone: 3 })).toEqual({
            favourites: ['😂', '🔥'],
            skinTone: 3,
        });
        expect(validatePrefs({})).toEqual({ favourites: [], skinTone: 0 });
    });

    it('refuses anything else', () => {
        rejects(() => validatePrefs({ favourites: ['nope'] }), /emoji/);
        rejects(() => validatePrefs({ skinTone: 6 }), /skinTone/);
    });
});
