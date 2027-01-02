/**
 * GitHub-as-database: read a JSON file from `main`, mutate it, commit it back.
 *
 * **One writer per file**: CI owns `films.json` and `listFilms.json`; the worker
 * owns `overrides.json`, `lists.json`, the watch logs under `watched/`,
 * `club.json`, `trophies.json`, and `responses.json`. There is no merge to get
 * wrong — only the sha to respect.
 *
 * Paths are constants in this module and never derived from request input, which
 * limits a stolen token to the files below rather than the whole repo. The two
 * exceptions, {@link watchedPath} and {@link memberImagePath}, take a member's
 * name, which the caller has already resolved against `MEMBER_EMAILS`.
 */

import { HttpError } from './errors';
import type { Env } from './types';
import { slugify } from './validate';

const GITHUB_API = 'https://api.github.com';
const USER_AGENT = 'film-club-editor';
const BRANCH = 'main';

/** The only JSON paths this worker will ever write. */
export const LISTS_PATH = 'src/assets/lists.json';
export const OVERRIDES_PATH = 'src/assets/overrides.json';
/**
 * One watch log per member, `src/assets/watched/<slug>.json`, each an array of
 * entries, newest watch first.
 *
 * Split by member rather than one shared file for three reasons. Two members
 * saving at once no longer contend for one sha. Each file stays far below the
 * 1 MB at which the Contents API stops returning content inline. And the site
 * fetches only the logs a page shows instead of everyone's.
 */
export const WATCHED_DIR = 'src/assets/watched';

/**
 * The log file for one member.
 *
 * `owner` must already be a club member's display name (`resolveOwner` returns
 * nothing else), so the only input that reaches the path is one of a handful of
 * names this worker was configured with. The pattern check is what makes a
 * future caller that passes something else fail rather than write elsewhere.
 * The site derives the same file name (`memberSlug` in `src/types/watched.ts`).
 */
export function watchedPath(owner: string): string {
    const slug = slugify(owner);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new HttpError(
            500,
            `Refusing to derive a watch-log path from ${JSON.stringify(owner)}.`
        );
    }
    return `${WATCHED_DIR}/${slug}.json`;
}
/**
 * Club awards on club films. Owned here for the same reason as the rest: the
 * sheet's `trophyNotes` column is a *different* field, read into `films.json` by
 * the sync and never written by this worker, so the two never contend.
 */
export const TROPHIES_PATH = 'src/assets/trophies.json';
/**
 * Member profiles. Nothing else writes this file; CI only validates it
 * (`jq empty` in `deploy.yml`).
 */
export const CLUB_PATH = 'src/assets/club.json';
/**
 * Reactions and comments on members' log entries. Its commits deploy only after
 * a quiet spell; see {@link DEFER_DEPLOY}.
 */
export const RESPONSES_PATH = 'src/assets/responses.json';

/**
 * Appended to a commit message to have `deploy.yml` wait before building.
 *
 * For writes that come in bursts. A member reacting to several log entries makes
 * one commit per tap. The deploy waits a minute before it starts, and the next
 * commit's run cancels the waiting one (the workflow's `cancel-in-progress`
 * group), so a burst costs one build. The build starts once the member stops.
 */
export const DEFER_DEPLOY = '[deferred deploy]';
/** Read-only: used to reject a rating write for a film the sheet doesn't know. */
export const FILMS_PATH = 'src/assets/films.json';
/**
 * Where uploaded profile pictures land. Vite copies `public/` into the build, so
 * a file here is served at `/images/members/…` once the Pages build finishes.
 *
 * The one directory this worker writes non-JSON into, and the only place a
 * committed path has *any* input in it — the member name, slugged. See
 * {@link memberImagePath} for what keeps that from being a path at all.
 */
export const MEMBER_IMAGE_DIR = 'public/images/members';
/** Uploaded custom reactions, served at `/images/reactions/…`. Named like avatars. */
export const REACTION_IMAGE_DIR = 'public/images/reactions';
/** The two directories {@link commitBinary} may write into. */
const BINARY_DIRS = [MEMBER_IMAGE_DIR, REACTION_IMAGE_DIR];

/** The club's library of uploaded reactions. */
export const CUSTOM_REACTIONS_PATH = 'src/assets/customReactions.json';

/**
 * Published watch-along tracks: one file per member per film, so two members
 * publishing at once never contend for a sha and no file grows with the club.
 */
export const WATCHALONG_DIR = 'src/assets/watchalongs';

/**
 * The track file for one member and film. Both parts are checked by pattern,
 * the same belt and braces as {@link watchedPath}: `owner` is a resolved member
 * and `imdbId` a validated id, but a future caller that passes something else
 * fails here rather than writing elsewhere.
 */
export function watchAlongPath(owner: string, imdbId: string): string {
    const slug = slugify(owner);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^tt\d{7,9}$/.test(imdbId)) {
        throw new HttpError(500, `Refusing to derive a watch-along path from ${owner}/${imdbId}.`);
    }
    return `${WATCHALONG_DIR}/${slug}/${imdbId}.json`;
}

interface ContentsResponse {
    content: string;
    /** `"none"`, with an empty `content`, for a file over 1 MB. */
    encoding?: string;
    sha: string;
}

function headers(env: Env, accept = 'application/vnd.github+json'): Record<string, string> {
    return {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        Accept: accept,
    };
}

// btoa/atob only handle Latin-1, so non-ASCII (curly quotes, em-dashes, accents)
// has to round-trip through UTF-8 bytes. Member-written blurbs are full of it.
function utf8ToBase64(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

function base64ToUtf8(base64: string): string {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
}

function contentsUrl(env: Env, path: string): string {
    const [owner, repo] = env.GITHUB_REPO.split('/');
    return `${GITHUB_API}/repos/${owner}/${repo}/contents/${path}`;
}

/**
 * Maps a GitHub failure to something the browser can act on.
 *
 * The PAT expires (a year at most) and will otherwise break saves with a
 * generic error a year from now, when nobody remembers this exists — so a 401
 * from GitHub is reported as exactly that rather than as "save failed".
 */
function githubError(path: string, status: number, body: string): HttpError {
    if (status === 401 || status === 403) {
        return new HttpError(
            502,
            `GitHub rejected the worker's credentials (${status}). The GITHUB_TOKEN secret is probably expired or under-scoped.`
        );
    }
    return new HttpError(
        502,
        `GitHub request for ${path} failed (${status}): ${body.slice(0, 200)}`
    );
}

/**
 * The text of a file the Contents API answered for. It leaves out the content
 * of a file over 1 MB, so that is fetched as the blob the response names, which
 * keeps the sha exactly the one that was read.
 */
async function contentsText(env: Env, path: string, meta: ContentsResponse): Promise<string> {
    if (meta.encoding !== 'none') return base64ToUtf8(meta.content.replace(/\n/g, ''));

    const [owner, repo] = env.GITHUB_REPO.split('/');
    const resp = await fetch(`${GITHUB_API}/repos/${owner}/${repo}/git/blobs/${meta.sha}`, {
        headers: headers(env, 'application/vnd.github.raw+json'),
    });
    if (!resp.ok) throw githubError(path, resp.status, await resp.text());
    return resp.text();
}

/** Reads a JSON file from `main`. A missing file is `{ data: null }`, not an error. */
export async function readJson<T>(
    env: Env,
    path: string
): Promise<{ data: T | null; sha: string | null }> {
    const resp = await fetch(contentsUrl(env, path), { headers: headers(env) });

    if (resp.status === 404) return { data: null, sha: null };
    if (!resp.ok) throw githubError(path, resp.status, await resp.text());

    const meta = (await resp.json()) as ContentsResponse;
    return { data: JSON.parse(await contentsText(env, path, meta)) as T, sha: meta.sha };
}

async function writeJson(
    env: Env,
    path: string,
    data: unknown,
    sha: string | null,
    message: string
): Promise<boolean> {
    // Trailing newline so the file matches what Prettier and the Python scripts
    // write; without it every worker commit shows a "\ No newline" diff.
    const content = `${JSON.stringify(data, null, 2)}\n`;

    // No `author`: GitHub then credits the authenticated PAT owner, which is the
    // only identity actually behind these writes. Naming the member here instead
    // would need an address GitHub can't mistake for someone else's account —
    // `<name>@users.noreply.github.com` resolves to whoever holds that username.
    // Who edited what is in the commit message, which is enough.
    const body: Record<string, unknown> = {
        message,
        content: utf8ToBase64(content),
        branch: BRANCH,
    };
    if (sha) body.sha = sha;

    const resp = await fetch(contentsUrl(env, path), {
        method: 'PUT',
        headers: headers(env),
        body: JSON.stringify(body),
    });

    if (resp.ok) return true;
    // 409 (and 422 for a stale sha) means someone committed in between: the
    // weekly closet sync, a deploy's derived-data commit, or another member.
    if (resp.status === 409 || resp.status === 422) return false;
    throw githubError(path, resp.status, await resp.text());
}

/** The sha of a file on `main`, or null when there is no file there. */
async function readSha(env: Env, path: string): Promise<string | null> {
    const resp = await fetch(contentsUrl(env, path), { headers: headers(env) });
    if (resp.status === 404) return null;
    if (!resp.ok) throw githubError(path, resp.status, await resp.text());

    const meta = (await resp.json()) as ContentsResponse;
    return meta.sha;
}

/**
 * Commits an already-base64 payload — an uploaded profile picture — verbatim.
 *
 * Separate from {@link commitJson} rather than a flag on it, because the two
 * differ in the thing that makes `commitJson` what it is: there is no read,
 * mutate, or sha-retry here. A path under {@link MEMBER_IMAGE_DIR} carries a
 * hash of its own content, so a file that already exists at one is byte-identical
 * to what is being written and the commit is skipped instead of retried.
 *
 * Returns false when the file was already there, which the caller reports as an
 * unchanged save rather than an error.
 */
export async function commitBinary(
    env: Env,
    path: string,
    base64: string,
    message: string
): Promise<boolean> {
    // Belt and braces around the one path this worker builds rather than
    // declares. `memberImagePath` already guarantees it; this is what makes a
    // future caller that doesn't unable to reach the rest of the repo.
    if (!BINARY_DIRS.some((dir) => path.startsWith(`${dir}/`)) || path.includes('..')) {
        throw new HttpError(500, `Refusing to write outside ${BINARY_DIRS.join(' or ')}.`);
    }

    if ((await readSha(env, path)) !== null) return false;

    const resp = await fetch(contentsUrl(env, path), {
        method: 'PUT',
        headers: headers(env),
        // No `sha`: the read above established there is nothing to replace, and
        // sending none makes GitHub refuse the write if that stopped being true
        // between the two calls.
        body: JSON.stringify({ message, content: base64, branch: BRANCH }),
    });

    if (resp.ok) return true;
    // Someone uploaded the identical image in the moment between the two calls —
    // the file is there and holds exactly these bytes, which is the outcome the
    // caller wanted.
    if (resp.status === 409 || resp.status === 422) return false;
    throw githubError(path, resp.status, await resp.text());
}

/**
 * Where one member's uploaded picture lives: their slugged name, a hash of the
 * image, and an extension the worker chose.
 *
 * **Nothing a client sends reaches this path.** The name comes from the resolved
 * member rather than the body, the extension from `AVATAR_TYPES`, and the middle
 * is a digest — so the strictest thing a caller controls is *which* member, and
 * that is already the authorization check. Content-addressed so re-uploading the
 * same picture costs no commit, and so a new one never has to overwrite a file
 * the deployed site is still serving.
 */
export async function memberImagePath(
    owner: string,
    extension: string,
    base64: string
): Promise<string> {
    return contentImagePath(MEMBER_IMAGE_DIR, owner, extension, base64);
}

/** Where an uploaded reaction lives. The same naming as {@link memberImagePath}. */
export async function reactionImagePath(
    owner: string,
    extension: string,
    base64: string
): Promise<string> {
    return contentImagePath(REACTION_IMAGE_DIR, owner, extension, base64);
}

async function contentImagePath(
    dir: string,
    owner: string,
    extension: string,
    base64: string
): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base64));
    const hash = Array.from(new Uint8Array(digest).slice(0, 5))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');

    // `slugify` leaves only `[a-z0-9-]`; a name that slugs to nothing at all
    // (which no club member's does) still has to produce a filename.
    const slug = slugify(owner) || 'member';
    return `${dir}/${slug}-${hash}.${extension}`;
}

/**
 * Deletes a file from `main`. Only used for a member's own watch-along track,
 * whose path the caller built with {@link watchAlongPath}. Returns false when
 * there was no file to delete.
 */
export async function deleteFile(env: Env, path: string, message: string): Promise<boolean> {
    if (!path.startsWith(`${WATCHALONG_DIR}/`) || path.includes('..')) {
        throw new HttpError(500, `Refusing to delete outside ${WATCHALONG_DIR}.`);
    }

    for (let attempt = 0; attempt < 2; attempt++) {
        const sha = await readSha(env, path);
        if (sha === null) return false;

        const resp = await fetch(contentsUrl(env, path), {
            method: 'DELETE',
            headers: headers(env),
            body: JSON.stringify({ message, sha, branch: BRANCH }),
        });
        if (resp.ok) return true;
        if (resp.status === 404) return false;
        if (resp.status !== 409 && resp.status !== 422) {
            throw githubError(path, resp.status, await resp.text());
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw new HttpError(409, `${path} kept changing underneath the delete. Try again.`);
}

/**
 * What a mutation decided to do. `commit: false` is a legitimate outcome — an
 * edit that changed nothing shouldn't produce a commit, because every commit to
 * `main` costs a full Pages build.
 */
export type CommitPlan<T, R> =
    { commit: true; next: T; message: string; result: R } | { commit: false; result: R };

/**
 * Read → mutate → commit, retried once if the file moved underneath us.
 *
 * The sha is the concurrency control. One retry, not a loop: GitHub applies
 * secondary rate limits to bursty content writes, and a second conflict on a
 * six-person club means something is genuinely wrong rather than merely busy.
 * The mutation runs again on freshly-read data, so the retry can't resurrect
 * the stale copy.
 *
 * `apply` may throw an {@link HttpError} — that is how "no such list" and "not
 * yours" are reported, since both are only knowable once the file is in hand.
 */
export async function commitJson<T, R>(
    env: Env,
    path: string,
    fallback: T,
    apply: (current: T) => CommitPlan<T, R>
): Promise<R> {
    for (let attempt = 0; attempt < 2; attempt++) {
        const { data, sha } = await readJson<T>(env, path);
        const plan = apply(data ?? fallback);
        if (!plan.commit) return plan.result;

        if (await writeJson(env, path, plan.next, sha, plan.message)) {
            return plan.result;
        }
        // Brief backoff before re-reading; the conflicting write has landed by
        // the time GitHub returns the 409, so this is politeness, not a wait.
        await new Promise((resolve) => setTimeout(resolve, 300));
    }

    throw new HttpError(
        409,
        `${path} kept changing underneath the save. Nothing was written — try again.`
    );
}

/** One member's row on a club film, as `films.json` holds it. */
export interface ClubRatingRow {
    user: string;
    score?: number | null;
    blurb?: string | null;
}

/**
 * What the worker needs from `films.json`: which films the club has, and each
 * one's rating rows.
 *
 * Fetched with the raw media type because `films.json` is over half a megabyte
 * and the base64 `content` field caps out at 1 MB.
 *
 * Cached per isolate for a minute, so a newly synced film may be unknown for up
 * to a minute, instead of re-downloading 500 KB on every save.
 */
const FILM_INDEX_TTL_MS = 60_000;

interface FilmIndex {
    ids: Set<string>;
    ratings: Map<string, ClubRatingRow[]>;
    fetchedAt: number;
}

let filmIndexCache: FilmIndex | null = null;

async function fetchFilmIndex(env: Env): Promise<FilmIndex> {
    if (filmIndexCache && Date.now() - filmIndexCache.fetchedAt < FILM_INDEX_TTL_MS) {
        return filmIndexCache;
    }

    const resp = await fetch(contentsUrl(env, FILMS_PATH), {
        headers: headers(env, 'application/vnd.github.raw'),
    });
    if (!resp.ok) throw githubError(FILMS_PATH, resp.status, await resp.text());

    const films = (await resp.json()) as Array<{
        imdbID?: string;
        movieClubInfo?: { clubRatings?: ClubRatingRow[] } | null;
    }>;
    const ids = new Set<string>();
    const ratings = new Map<string, ClubRatingRow[]>();
    for (const film of films) {
        if (typeof film?.imdbID !== 'string') continue;
        ids.add(film.imdbID);
        ratings.set(film.imdbID, film.movieClubInfo?.clubRatings ?? []);
    }

    filmIndexCache = { ids, ratings, fetchedAt: Date.now() };
    return filmIndexCache;
}

/** The set of IMDb ids the club has actually watched. Checked when a write names a club film. */
export async function fetchClubFilmIds(env: Env): Promise<Set<string>> {
    return (await fetchFilmIndex(env)).ids;
}

/** A member's row on a club film, or undefined when `films.json` has none. */
export async function fetchClubRating(
    env: Env,
    imdbId: string,
    user: string
): Promise<ClubRatingRow | undefined> {
    const rows = (await fetchFilmIndex(env)).ratings.get(imdbId) ?? [];
    return rows.find((row) => row.user?.toLowerCase() === user.toLowerCase());
}
