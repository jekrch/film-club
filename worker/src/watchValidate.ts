/**
 * Validation for watch-alongs and custom reactions: the same trust boundary as
 * `validate.ts`, kept in its own module because the shapes have nothing in
 * common with the rest. Pure like that module, and for the same reason: the
 * site's jest suite runs these tests directly.
 *
 * A **track** is one member's timecoded reactions to one film. It's stored in
 * the recorder's *player time* (the number on their own TV), with the start
 * mark beside it, so a viewer on a different copy lines up by subtracting one
 * mark and adding their own. See `docs/watch-along-plan.md`.
 */

import { badRequest } from './errors';
import type {
    CustomReactionUpload,
    TrackSource,
    WatchCue,
    WatchPrefs,
    WatchTrackInput,
} from './types';
import { base64ByteLength } from './validate';

export const WATCH_LIMITS = {
    /** Cues on one track. A busy film draws a few hundred; this is a runaway bound. */
    cues: 3000,
    /** One cue's line of text. A remark, not a review. */
    text: 500,
    /** The track's own note ("watched the 2023 restoration"). */
    note: 300,
    /** Where they watched, when it isn't one of the presets. */
    sourceLabel: 60,
    edition: 80,
    /** Player time, seconds. Longer than any film plus an intermission. */
    maxTime: 6 * 60 * 60,
    /** Identical repeated taps fold into one cue, up to this many. */
    count: 99,
    /** Emoji and pictures one reaction may put together. */
    parts: 12,
    /** Starred reactions in a member's picker. */
    favourites: 96,
    /** The publish body and a draft backup. 3,000 cues is well under this. */
    trackBody: 512 * 1024,
    /** Drafts one member may have backed up at once. */
    drafts: 50,
    /**
     * An uploaded reaction. A GIF arrives as is so its animation survives, which
     * is what sets this; a still image is resized in the browser to a few KB.
     */
    reactionBytes: 1024 * 1024,
    /** Base64 costs a third on top, and the JSON around it a few bytes more. */
    reactionBody: 1450 * 1024,
    /** Uploads one member may have in the library. */
    customPerMember: 60,
    customLabel: 40,
} as const;

/** Where a member watched. `other` is also what a missing or unknown kind becomes. */
export const SOURCE_KINDS = ['criterion-channel', 'streaming', 'disc', 'cinema', 'other'] as const;

/**
 * The upload types, mapped to the extension the committed file gets. Unlike
 * an avatar, GIF is allowed: the browser sends a GIF untouched rather than
 * re-encoding it through a canvas, so the animation survives.
 */
export const CUSTOM_REACTION_TYPES: Readonly<Record<string, string>> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

/**
 * The only image a cue may point at: one the worker committed under
 * `public/images/reactions/`, named `<member slug>-<10 hex>.<ext>`. Checked by
 * shape, so a cue can't carry an arbitrary URL into an `<img src>`.
 */
export const REACTION_IMAGE_PATTERN =
    /^\/images\/reactions\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{10}\.(?:png|jpg|webp|gif)$/;

/**
 * One emoji, as a string: pictographs, with the skin tone modifiers, joiners,
 * variation selectors, keycaps and tag characters that build sequences like
 * 👩🏽‍🚀, 1️⃣ or a subdivision flag. It must hold at least one pictograph,
 * regional indicator or keycap, so a bare digit or `#` isn't an emoji. The art
 * comes from the site's own copy of Twemoji, so nothing here reaches a URL.
 */
const EMOJI_CHARS =
    /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|⃣|[\u{E0020}-\u{E007F}])+$/u;
const EMOJI_CORE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const EMOJI_MAX_LENGTH = 32;

export const isEmoji = (value: string): boolean =>
    value.length <= EMOJI_MAX_LENGTH && EMOJI_CHARS.test(value) && EMOJI_CORE.test(value);

/** One part of a reaction: an emoji, or an uploaded reaction's path. */
export function validatePart(value: unknown, field: string): string {
    if (typeof value === 'string' && (isEmoji(value) || REACTION_IMAGE_PATTERN.test(value))) {
        return value;
    }
    throw badRequest(`${field}: expected an emoji or an uploaded reaction`);
}

/** Client-made cue ids: short, lowercase, URL-safe. */
const CUE_ID_PATTERN = /^[a-z0-9]{6,16}$/;

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function asRecord(body: unknown, what: string): Record<string, unknown> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        throw badRequest(`${what}: expected a JSON object`);
    }
    return body as Record<string, unknown>;
}

function optionalText(value: unknown, max: number, field: string): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string') throw badRequest(`${field}: expected a string or null`);
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    if (trimmed.length > max) {
        throw badRequest(`${field}: ${trimmed.length} characters exceeds the ${max} limit`);
    }
    return trimmed;
}

/** A time on the track, in seconds, kept to a tenth. */
function validateTime(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw badRequest(`${field}: expected a number of seconds`);
    }
    if (value < 0 || value > WATCH_LIMITS.maxTime) {
        throw badRequest(`${field}: must be between 0 and ${WATCH_LIMITS.maxTime} seconds`);
    }
    return Math.round(value * 10) / 10;
}

/** An ISO instant from the client, or the fallback when it's missing or unreadable. */
function instant(value: unknown, fallback: string): string {
    if (typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))) {
        return value;
    }
    return fallback;
}

export function validateTrackSource(value: unknown): TrackSource {
    if (value === null || value === undefined) return { kind: 'other', label: null, edition: null };
    const raw = asRecord(value, 'source');
    const kind = (SOURCE_KINDS as readonly string[]).includes(raw.kind as string)
        ? (raw.kind as TrackSource['kind'])
        : 'other';
    return {
        kind,
        label: optionalText(raw.label, WATCH_LIMITS.sourceLabel, 'source.label'),
        edition: optionalText(raw.edition, WATCH_LIMITS.edition, 'source.edition'),
    };
}

/** One cue, rebuilt from its named fields. */
export function validateCue(value: unknown, index: number, now: string): WatchCue {
    const field = `cues[${index}]`;
    const raw = asRecord(value, field);

    if (typeof raw.id !== 'string' || !CUE_ID_PATTERN.test(raw.id)) {
        throw badRequest(`${field}.id: expected a short lowercase id`);
    }

    const rawParts = raw.parts ?? [];
    if (!Array.isArray(rawParts)) throw badRequest(`${field}.parts: expected an array`);
    if (rawParts.length > WATCH_LIMITS.parts) {
        throw badRequest(`${field}.parts: at most ${WATCH_LIMITS.parts} in one reaction`);
    }
    const parts = rawParts.map((part, i) => validatePart(part, `${field}.parts[${i}]`));

    const text = optionalText(raw.text, WATCH_LIMITS.text, `${field}.text`);
    if (parts.length === 0 && text === null) {
        throw badRequest(`${field}: a cue needs an emoji, a picture, or some words`);
    }

    const cue: WatchCue = {
        id: raw.id,
        t: validateTime(raw.t, `${field}.t`),
        parts,
        text,
        createdAt: instant(raw.createdAt, now),
        editedAt:
            raw.editedAt === null || raw.editedAt === undefined ? null : instant(raw.editedAt, now),
    };

    if (raw.count !== undefined && raw.count !== null && raw.count !== 1) {
        if (
            typeof raw.count !== 'number' ||
            !Number.isInteger(raw.count) ||
            raw.count < 2 ||
            raw.count > WATCH_LIMITS.count
        ) {
            throw badRequest(
                `${field}.count: expected a whole number from 2 to ${WATCH_LIMITS.count}`
            );
        }
        cue.count = raw.count;
    }

    return cue;
}

/**
 * What a member publishes: their cues, where they watched, and the start mark.
 *
 * Cues come back sorted by time (ties by when they were made), so the stored
 * file reads in film order and a republish that only reordered nothing makes no
 * diff. An empty track is refused: unpublishing is how a track goes away.
 */
export function validateTrackInput(body: unknown, now: string): WatchTrackInput {
    const raw = asRecord(body, 'track');

    if (!Array.isArray(raw.cues)) throw badRequest('cues: expected an array');
    if (raw.cues.length === 0) throw badRequest('cues: a track needs at least one reaction');
    if (raw.cues.length > WATCH_LIMITS.cues) {
        throw badRequest(`cues: ${raw.cues.length} exceeds the ${WATCH_LIMITS.cues} limit`);
    }

    const seen = new Set<string>();
    const cues = raw.cues.map((value, index) => {
        const cue = validateCue(value, index, now);
        if (seen.has(cue.id)) throw badRequest(`cues[${index}].id: "${cue.id}" appears twice`);
        seen.add(cue.id);
        return cue;
    });
    cues.sort((a, b) => a.t - b.t || a.createdAt.localeCompare(b.createdAt));

    const startMark =
        raw.startMark === null || raw.startMark === undefined
            ? null
            : validateTime(raw.startMark, 'startMark');

    return {
        startMark,
        source: validateTrackSource(raw.source),
        note: optionalText(raw.note, WATCH_LIMITS.note, 'note'),
        cues,
    };
}

/**
 * A draft backup. Stored as the client sent it: the worker never reads a draft
 * back into anything but the same member's browser, so beyond being an object
 * the body is opaque. The size cap is `readBody`'s.
 */
export function validateDraft(body: unknown): { updatedAt: string | null; cues: number } {
    const raw = asRecord(body, 'draft');
    return {
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : null,
        cues: Array.isArray(raw.cues) ? raw.cues.length : 0,
    };
}

/**
 * An uploaded reaction. The same three checks as an avatar (a type the site
 * can serve, real base64, within the cap), plus a label for its alt text and
 * tooltip.
 */
export function validateCustomReactionUpload(body: unknown): CustomReactionUpload {
    const raw = asRecord(body, 'reaction');

    const contentType =
        typeof raw.contentType === 'string' ? raw.contentType.trim().toLowerCase() : '';
    const extension = CUSTOM_REACTION_TYPES[contentType];
    if (!extension) {
        throw badRequest(
            `contentType: expected one of ${Object.keys(CUSTOM_REACTION_TYPES).join(', ')}`
        );
    }

    if (typeof raw.data !== 'string') throw badRequest('data: expected base64 image data');
    const base64 = raw.data.trim();
    if (base64.length === 0 || base64.length % 4 !== 0 || !BASE64_PATTERN.test(base64)) {
        throw badRequest('data: expected base64 image data');
    }

    const bytes = base64ByteLength(base64);
    if (bytes > WATCH_LIMITS.reactionBytes) {
        throw badRequest(
            `data: ${Math.round(bytes / 1024)} KB exceeds the ${WATCH_LIMITS.reactionBytes / 1024} KB limit`
        );
    }

    const label = optionalText(raw.label, WATCH_LIMITS.customLabel, 'label') ?? 'Custom reaction';
    return { contentType, extension, base64, bytes, label };
}

/** A member's picker settings, for the prefs backup. */
export function validatePrefs(body: unknown): WatchPrefs {
    const raw = asRecord(body, 'prefs');
    const favourites = raw.favourites ?? [];
    if (!Array.isArray(favourites)) throw badRequest('favourites: expected an array');
    if (favourites.length > WATCH_LIMITS.favourites) {
        throw badRequest(`favourites: at most ${WATCH_LIMITS.favourites}`);
    }
    const skinTone = raw.skinTone ?? 0;
    if (
        typeof skinTone !== 'number' ||
        !Number.isInteger(skinTone) ||
        skinTone < 0 ||
        skinTone > 5
    ) {
        throw badRequest('skinTone: expected a whole number from 0 to 5');
    }
    return {
        favourites: [
            ...new Set(favourites.map((part, i) => validatePart(part, `favourites[${i}]`))),
        ],
        skinTone,
    };
}
