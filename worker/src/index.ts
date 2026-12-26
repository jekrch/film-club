/**
 * The film-club editing worker: auth → validate → commit.
 *
 * Verifies the signed-in member, validates the payload, and commits the result
 * to the repo. The site stays static; a save is live once the Pages build
 * triggered by the commit finishes, about a minute.
 *
 * Six kinds of file, one writer each: `overrides.json` for club films — scores,
 * reviews, and the film's own record — `lists.json` for member lists,
 * `watched/<member>.json` for personal watch logs (one per member),
 * `club.json` for member profiles,
 * `trophies.json` for awards, and `responses.json` for reactions and comments
 * on log entries. CI owns `films.json` and `listFilms.json`, which this worker
 * never touches.
 *
 * `responses.json` writes come in bursts, so their deploy waits until the
 * burst is over; see `DEFER_DEPLOY` in `github.ts`.
 *
 * So adding a film commits an `added` marker to `overrides.json`, and
 * `create_submitted_films.py` builds the full record on the next deploy.
 */

import { authenticate, memberNames } from './auth';
import { HttpError, badRequest, forbidden, notFound } from './errors';
import { IMAGE_PROXY_PATH, proxyImage } from './imageProxy';
import {
    CLUB_PATH,
    CUSTOM_REACTIONS_PATH,
    DEFER_DEPLOY,
    LISTS_PATH,
    OVERRIDES_PATH,
    RESPONSES_PATH,
    TROPHIES_PATH,
    commitBinary,
    commitJson,
    deleteFile,
    fetchClubFilmIds,
    fetchClubRating,
    memberImagePath,
    reactionImagePath,
    readJson,
    watchAlongPath,
    watchedPath,
    type ClubRatingRow,
    type CommitPlan,
} from './github';
import { lookupFilm, searchFilms } from './omdb';
import { SIGNIN_REDIRECT_PATH, signinRedirect } from './signinRedirect';
import type {
    CustomReaction,
    CustomReactionsFile,
    DraftNamespace,
    Env,
    FilmListDefinition,
    FilmOverride,
    FilmOverrideRecord,
    Member,
    OverridesFile,
    RatingOverride,
    ReactionKey,
    ResponseComment,
    ResponseThread,
    ResponsesFile,
    TeamMember,
    TrophiesFile,
    Trophy,
    WatchedEntry,
    WatchedLog,
    WatchTrack,
} from './types';
import {
    FILM_PATCH_FIELDS,
    firstAddedStamps,
    LIMITS,
    REACTION_KEYS,
    assertMayDeleteComment,
    assertMayEditComment,
    assertMayEditTrophy,
    assignCommentId,
    assignListId,
    assignTrophyId,
    parseImdbIdQuery,
    parseThreadId,
    resolveListOwner,
    resolveOwner,
    slugify,
    validateAvatarUpload,
    validateCommentInput,
    validateFilmPatch,
    validateImdbId,
    validateListInput,
    validateProfilePatch,
    validateRatingPatch,
    validateReactionKey,
    validateSearchPage,
    validateTrophyInput,
    validateWatchedPatch,
    type FilmPatch,
    type ThreadTarget,
    type ProfilePatch,
    type RatingPatch,
    type TrophyInput,
    type WatchedPatch,
} from './validate';
import {
    WATCH_LIMITS,
    validateCustomReactionUpload,
    validateDraft,
    validatePrefs,
    validateTrackInput,
} from './watchValidate';

const EMPTY_OVERRIDES: OverridesFile = { films: {} };
const EMPTY_LISTS: FilmListDefinition[] = [];
const EMPTY_WATCHED: WatchedEntry[] = [];
const EMPTY_TROPHIES: TrophiesFile = { films: {} };
const EMPTY_RESPONSES: ResponsesFile = { threads: {} };
const EMPTY_THREAD: ResponseThread = { reactions: {}, comments: [] };
/**
 * There is no empty club: `club.json` is the roster the whole site is built
 * around, and a missing or emptied file is a repo problem rather than a state
 * this worker should quietly write into.
 */
const EMPTY_CLUB: TeamMember[] = [];

/**
 * Commit timestamps drop milliseconds to match the `2026-08-12T19:04:11Z` form
 * used elsewhere in the data files.
 */
function timestamp(): string {
    return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Today in UTC, the default watch date for a film logged without one. */
function today(): string {
    return new Date().toISOString().slice(0, 10);
}

// --- CORS ---------------------------------------------------------------

/**
 * `ALLOWED_ORIGIN` is a comma-separated list so localhost and production can
 * share one deployment. The header is echoed only for an exact match — never
 * `*`, since these requests carry a credential.
 */
function corsHeaders(request: Request, env: Env): Record<string, string> {
    const origin = request.headers.get('Origin');
    const allowed = (env.ALLOWED_ORIGIN || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

    const headers: Record<string, string> = {
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
    };
    if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
}

function json(data: unknown, status: number, cors: Record<string, string>): Response {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
    });
}

// --- Request helpers ----------------------------------------------------

/**
 * Parses the body, refusing anything over the size cap *before* parsing it.
 * `Content-Length` is a hint the client controls, so the real check is on the
 * bytes that actually arrived.
 *
 * The cap is a parameter so avatar uploads can use a larger one without raising
 * it for every other route.
 */
async function readBody(request: Request, limit: number = LIMITS.body): Promise<unknown> {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > limit) {
        throw badRequest(`Request body exceeds the ${limit / 1024} KB limit.`);
    }
    if (!text.trim()) throw badRequest('Expected a JSON body.');
    try {
        return JSON.parse(text);
    } catch {
        throw badRequest('Body is not valid JSON.');
    }
}

// --- Handlers -----------------------------------------------------------

/**
 * Applies a validated patch to the caller's rating override.
 *
 * Field-level merge, not replace: only the keys the body carried are touched,
 * so saving a blurb leaves the score alone. `updatedBy`/`updatedAt` are
 * provenance for humans reading the file — `apply_overrides.py` whitelists the
 * fields it copies into `films.json` and these aren't among them. The stamps from
 * {@link firstAddedStamps} are, and they keep their first value through every
 * later save, because `existing` carries them.
 */
function mergeRating(
    existing: RatingOverride | undefined,
    patch: RatingPatch,
    sheet: ClubRatingRow | undefined,
    member: Member
): RatingOverride {
    const now = timestamp();
    return {
        ...existing,
        ...patch,
        ...firstAddedStamps(existing, patch, sheet, now),
        updatedBy: member.name,
        updatedAt: now,
    };
}

/** True when the patch would leave the stored override's real fields unchanged. */
function ratingUnchanged(existing: RatingOverride | undefined, patch: RatingPatch): boolean {
    if (!existing) return false;
    return (Object.keys(patch) as Array<keyof RatingPatch>).every(
        (field) => field in existing && existing[field] === patch[field]
    );
}

async function putRating(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string
): Promise<unknown> {
    const body = await readBody(request);
    const patch = validateRatingPatch(body);
    // An admin filling in the evening's scores writes five rows that aren't
    // theirs; everyone else gets their own name back whatever they sent.
    const owner = resolveOwner(
        (body as Record<string, unknown>).owner,
        member,
        memberNames(env),
        'ratings'
    );

    await assertClubFilm(env, imdbId);

    const user = owner.toLowerCase();
    // Read before the commit rather than inside it: the mutation has to stay
    // synchronous, and a retry doesn't need a newer copy of the sheet's row.
    const sheet = await fetchClubRating(env, imdbId, user);

    return commitJson<OverridesFile, unknown>(
        env,
        OVERRIDES_PATH,
        EMPTY_OVERRIDES,
        (current): CommitPlan<OverridesFile, unknown> => {
            const films = { ...(current.films ?? {}) };
            const film = films[imdbId] ?? { ratings: {} };
            const existing = film.ratings[user];

            if (ratingUnchanged(existing, patch)) {
                return {
                    commit: false,
                    result: { imdbID: imdbId, owner, rating: existing, changed: false },
                };
            }

            const rating = mergeRating(existing, patch, sheet, member);
            films[imdbId] = { ...film, ratings: { ...film.ratings, [user]: rating } };

            return {
                commit: true,
                next: { ...current, films },
                message:
                    owner === member.name
                        ? `Update rating: ${member.name} on ${imdbId}`
                        : `Update rating: ${owner} on ${imdbId} (by ${member.name})`,
                result: { imdbID: imdbId, owner, rating, changed: true },
            };
        }
    );
}

/**
 * Drops the override and hands the row back to the sheet.
 *
 * This is the revert action behind the film page's "edited on the site" marker.
 * It removes the member's key entirely rather than nulling its fields, because
 * a `null` is itself an override meaning "deliberately blank".
 */
async function deleteRating(
    env: Env,
    member: Member,
    imdbId: string,
    requestedOwner: string | null
): Promise<unknown> {
    const owner = resolveOwner(requestedOwner, member, memberNames(env), 'ratings');
    const user = owner.toLowerCase();

    return commitJson<OverridesFile, unknown>(
        env,
        OVERRIDES_PATH,
        EMPTY_OVERRIDES,
        (current): CommitPlan<OverridesFile, unknown> => {
            const film = current.films?.[imdbId];
            if (!film?.ratings?.[user]) {
                throw notFound(`No override to revert for ${owner} on ${imdbId}.`);
            }

            const ratings = { ...film.ratings };
            delete ratings[user];

            const films = { ...current.films };
            // Drop the film key once nothing is left on it — no overrides, no
            // film record — so the file doesn't accumulate empty shells. A film
            // added on the site keeps its key: that record is what CI reads.
            if (filmRecordEmpty({ ...film, ratings })) delete films[imdbId];
            else films[imdbId] = { ...film, ratings };

            return {
                commit: true,
                next: { ...current, films },
                message: `Revert rating: ${owner} on ${imdbId}`,
                result: { imdbID: imdbId, owner, reverted: true },
            };
        }
    );
}

// --- Club films ---------------------------------------------------------

/**
 * True when nothing is left on a film's record — no overrides, no club fields,
 * no submission — and the key should go rather than sit there as an empty shell.
 */
function filmRecordEmpty(record: FilmOverrideRecord): boolean {
    return (
        Object.keys(record.ratings ?? {}).length === 0 &&
        record.film === undefined &&
        record.added === undefined
    );
}

/**
 * Refuses a write about a film the club doesn't have.
 *
 * A club film is one in `films.json` or with a pending submission in
 * `overrides.json` (added on the site, not yet built by CI), so a member can
 * score a film right after adding it.
 *
 * `overrides.json` is only read on a miss; a hit costs just the cached id set.
 */
async function assertClubFilm(env: Env, imdbId: string): Promise<void> {
    if ((await fetchClubFilmIds(env)).has(imdbId)) return;

    const { data } = await readJson<OverridesFile>(env, OVERRIDES_PATH);
    if (data?.films?.[imdbId]?.added) return;

    throw notFound(`${imdbId} isn't a club film yet. Add it from the films page first.`);
}

/**
 * Applies a validated patch to a film's club record.
 *
 * Field-level merge, exactly like {@link mergeRating}: only the keys the body
 * carried are touched, so setting the watch date leaves a curated backdrop
 * alone and an untouched field still defers to the sheet.
 */
function mergeFilm(
    existing: FilmOverride | undefined,
    patch: FilmPatch,
    member: Member
): FilmOverride {
    return { ...existing, ...patch, updatedBy: member.name, updatedAt: timestamp() };
}

/** True when the patch would leave the stored record's real fields unchanged. */
function filmUnchanged(existing: FilmOverride | undefined, patch: FilmPatch): boolean {
    if (!existing) return false;
    return (Object.keys(patch) as Array<keyof FilmPatch>).every(
        (field) => field in existing && existing[field] === patch[field]
    );
}

/**
 * Records a film's club details — whose pick it was, when the club watched it,
 * and the two pieces of art the site can't get right on its own — and, for an
 * id the club doesn't have yet, adds the film.
 *
 * **One route, two things, deliberately.** Adding a film and editing one are the
 * same write against the same record; what separates them is whether
 * `films.json` already knows the id, which is a fact about the repo rather than
 * about the request. Splitting them into `POST` and `PUT` would mean a client
 * deciding which to call from data it reads five minutes stale, and getting it
 * wrong on exactly the film someone else added in the meantime.
 *
 * Any member may write this, unlike a rating. A film's record is club property
 * rather than anyone's own row — the same reasoning as a trophy, whose recipient
 * is data and not a claim — and one person usually enters the whole evening.
 *
 * What creating adds is a {@link FilmSubmission} marker and an OMDb lookup to
 * back it (see {@link lookupFilm}). Neither is a club fact; both exist so CI can
 * build the film and the site can name it while that happens.
 */
async function putFilm(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string
): Promise<unknown> {
    const patch = validateFilmPatch(await readBody(request), memberNames(env));

    const known = (await fetchClubFilmIds(env)).has(imdbId);
    if (known && Object.keys(patch).length === 0) {
        throw badRequest(`film: nothing to update (expected one of ${FILM_PATCH_FIELDS})`);
    }

    // Only for a film the club doesn't have: an id OMDb can't resolve would
    // commit fine and then fail in CI forever. Outside `commitJson` because the
    // mutation below can run twice and must make no requests of its own.
    const hit = known ? null : await lookupFilm(env, imdbId);

    return commitJson<OverridesFile, unknown>(
        env,
        OVERRIDES_PATH,
        EMPTY_OVERRIDES,
        (current): CommitPlan<OverridesFile, unknown> => {
            const films = { ...(current.films ?? {}) };
            const record: FilmOverrideRecord = films[imdbId] ?? { ratings: {} };
            const existing = record.film;

            // A film already submitted keeps its original marker: the second
            // save is an edit of that submission, not a re-adding of it, and
            // `addedBy` is who to ask about a film nobody recognizes.
            const added =
                known || record.added
                    ? record.added
                    : {
                          addedBy: member.name,
                          addedAt: timestamp(),
                          title: hit?.title ?? imdbId,
                          year: hit?.year ?? null,
                      };

            const created = added !== undefined && record.added === undefined;

            if (!created && filmUnchanged(existing, patch)) {
                return {
                    commit: false,
                    result: {
                        imdbID: imdbId,
                        film: existing,
                        added,
                        created: false,
                        changed: false,
                    },
                };
            }

            const film = mergeFilm(existing, patch, member);
            films[imdbId] = added === undefined ? { ...record, film } : { ...record, film, added };

            return {
                commit: true,
                next: { ...current, films },
                message: created
                    ? `Add film: ${added?.title ?? imdbId} (${member.name})`
                    : `Update film: ${member.name} on ${imdbId}`,
                result: { imdbID: imdbId, film, added, created, changed: true },
            };
        }
    );
}

/**
 * Drops a film's club record and hands it back to the sheet — or, for a film
 * added here that CI hasn't built yet, withdraws it altogether.
 *
 * The two cases are one action from the member's side ("undo this") and have to
 * be different underneath, because only one of them is reversible. Before CI
 * runs, a submission is a few lines in `overrides.json` and removing them
 * removes the film. After it runs, the record is in `films.json` — which this
 * worker may not write — so what a revert can still do is give the fields back
 * to the sheet, and the entry itself stays until someone edits the repo. The
 * response says which happened rather than leaving the member to infer it.
 *
 * Withdrawing is narrower than editing, on the {@link assertMayEditTrophy}
 * reasoning: any member may correct a film's details, but un-adding someone
 * else's film is the submitter's call, or an admin's.
 */
async function deleteFilm(env: Env, member: Member, imdbId: string): Promise<unknown> {
    const built = (await fetchClubFilmIds(env)).has(imdbId);

    return commitJson<OverridesFile, unknown>(
        env,
        OVERRIDES_PATH,
        EMPTY_OVERRIDES,
        (current): CommitPlan<OverridesFile, unknown> => {
            const record = current.films?.[imdbId];
            if (!record?.film && !record?.added) {
                throw notFound(`No film record to revert for ${imdbId}.`);
            }

            // Pending: the submission is the film, so this un-adds it.
            const withdrawn = record.added !== undefined && !built;
            if (withdrawn && record.added && !member.admin) {
                if (record.added.addedBy.toLowerCase() !== member.name.toLowerCase()) {
                    throw forbidden(
                        `${record.added.addedBy} added ${record.added.title}. Only they can withdraw it.`
                    );
                }
            }

            const next: FilmOverrideRecord = { ratings: record.ratings ?? {} };
            // A film CI has already built keeps its marker: the entry in
            // `films.json` is still one that arrived this way, and dropping the
            // provenance would not remove the film it describes.
            if (!withdrawn && record.added) next.added = record.added;

            const films = { ...current.films };
            if (filmRecordEmpty(next)) delete films[imdbId];
            else films[imdbId] = next;

            return {
                commit: true,
                next: { ...current, films },
                message: withdrawn
                    ? `Withdraw film: ${record.added?.title ?? imdbId} (${member.name})`
                    : `Revert film: ${member.name} on ${imdbId}`,
                result: { imdbID: imdbId, withdrawn, reverted: true },
            };
        }
    );
}

// --- Watch log ----------------------------------------------------------

/**
 * Newest watch first, which is the order the site renders and therefore the
 * order the file is stored in — a member reading the raw JSON sees their log
 * the same way round as their page.
 *
 * Ties break on `imdbID` so the sort is total: two films watched the same day
 * must not swap places from one save to the next, or every commit would show a
 * reordering that isn't a change.
 */
function sortWatched(entries: WatchedEntry[]): WatchedEntry[] {
    return [...entries].sort((a, b) =>
        a.watchDate === b.watchDate
            ? a.imdbID.localeCompare(b.imdbID)
            : b.watchDate.localeCompare(a.watchDate)
    );
}

/** The stored fields, minus the `updatedAt` provenance a no-op save shouldn't touch. */
function watchedUnchanged(existing: WatchedEntry | undefined, next: WatchedEntry): boolean {
    return (
        existing !== undefined &&
        existing.watchDate === next.watchDate &&
        existing.score === next.score &&
        existing.scoreQualifier === next.scoreQualifier &&
        existing.blurb === next.blurb &&
        existing.image === next.image &&
        existing.posterImage === next.posterImage &&
        existing.trailerKey === next.trailerKey &&
        existing.hideTrailer === next.hideTrailer &&
        (existing.streamUrl ?? null) === next.streamUrl
    );
}

/**
 * Logs a film as watched, or edits an entry already logged.
 *
 * One entry per film per member: a rewatch moves the existing entry's date
 * rather than adding a second row, which is what keeps the log keyed by
 * `imdbID` and the URL `PUT /api/watched/:imdbId` meaningful.
 *
 * There is deliberately **no** club-film check here, unlike `PUT …/rating`. The
 * whole point of the log is films the club never watched, and a member may also
 * log one it did — that entry's score is theirs alone and never reaches
 * `films.json`, because nothing in CI reads this file into club data.
 */
async function putWatched(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string
): Promise<unknown> {
    const body = await readBody(request);
    const patch: WatchedPatch = validateWatchedPatch(body);
    const owner = resolveOwner((body as Record<string, unknown>).owner, member, memberNames(env));

    return commitJson<WatchedEntry[], unknown>(
        env,
        watchedPath(owner),
        EMPTY_WATCHED,
        (current): CommitPlan<WatchedEntry[], unknown> => {
            const entries = [...current];
            const index = entries.findIndex((entry) => entry.imdbID === imdbId);
            const existing = index === -1 ? undefined : entries[index];

            if (existing === undefined && entries.length >= LIMITS.watched) {
                throw badRequest(`A watch log holds at most ${LIMITS.watched} films.`);
            }

            // A field the body didn't carry keeps what was stored; on a first
            // log there is nothing stored, so it starts blank — except the date,
            // which defaults to today so "I watched this" is a one-field save.
            const next: WatchedEntry = {
                imdbID: imdbId,
                watchDate: patch.watchDate ?? existing?.watchDate ?? today(),
                score: 'score' in patch ? (patch.score ?? null) : (existing?.score ?? null),
                scoreQualifier:
                    'scoreQualifier' in patch
                        ? (patch.scoreQualifier ?? null)
                        : (existing?.scoreQualifier ?? null),
                blurb: 'blurb' in patch ? (patch.blurb ?? null) : (existing?.blurb ?? null),
                image: 'image' in patch ? (patch.image ?? null) : (existing?.image ?? null),
                posterImage:
                    'posterImage' in patch
                        ? (patch.posterImage ?? null)
                        : (existing?.posterImage ?? null),
                trailerKey:
                    'trailerKey' in patch
                        ? (patch.trailerKey ?? null)
                        : (existing?.trailerKey ?? null),
                hideTrailer:
                    'hideTrailer' in patch
                        ? (patch.hideTrailer ?? false)
                        : (existing?.hideTrailer ?? false),
                streamUrl:
                    'streamUrl' in patch
                        ? (patch.streamUrl ?? null)
                        : (existing?.streamUrl ?? null),
                updatedAt: timestamp(),
            };

            if (watchedUnchanged(existing, next)) {
                return {
                    commit: false,
                    result: { entry: existing, created: false, changed: false },
                };
            }

            if (index === -1) entries.push(next);
            else entries[index] = next;

            return {
                commit: true,
                next: sortWatched(entries),
                message: `${existing ? 'Update' : 'Log'} watched: ${owner} on ${imdbId}`,
                result: { entry: next, created: index === -1, changed: true },
            };
        }
    );
}

/** Removes one film from a member's log entirely — score, review, and date with it. */
async function deleteWatched(
    env: Env,
    member: Member,
    imdbId: string,
    requestedOwner: string | null
): Promise<unknown> {
    const owner = resolveOwner(requestedOwner, member, memberNames(env));

    return commitJson<WatchedEntry[], unknown>(
        env,
        watchedPath(owner),
        EMPTY_WATCHED,
        (current): CommitPlan<WatchedEntry[], unknown> => {
            if (!current.some((entry) => entry.imdbID === imdbId)) {
                throw notFound(`${owner} hasn't logged ${imdbId} as watched.`);
            }

            // A cleared log stays as an empty file rather than being deleted:
            // `commitJson` only ever writes, and an empty array reads the same
            // as no file to everything downstream.
            return {
                commit: true,
                next: current.filter((entry) => entry.imdbID !== imdbId),
                message: `Remove watched: ${owner} on ${imdbId}`,
                result: { imdbID: imdbId, owner, deleted: true },
            };
        }
    );
}

/**
 * Creates or replaces one list.
 *
 * The id in the path is only a lookup key. On create the worker assigns the id
 * itself and returns it — so a rename later changes the name and leaves
 * the URL alone, which is why the id can't be derived from the name at render
 * time. Clients that are creating should PUT to `/api/lists/new`; any unmatched
 * id behaves the same way.
 */
async function putList(
    request: Request,
    env: Env,
    member: Member,
    pathId: string
): Promise<unknown> {
    const body = await readBody(request);
    const input = validateListInput(body);
    // Resolved per branch rather than up front: on an update, an absent `owner`
    // has to mean the stored owner, which isn't known until the file is read.
    const requestedOwner = (body as Record<string, unknown>).owner;
    const names = memberNames(env);

    return commitJson<FilmListDefinition[], unknown>(
        env,
        LISTS_PATH,
        EMPTY_LISTS,
        (current): CommitPlan<FilmListDefinition[], unknown> => {
            const lists = [...current];
            const index = lists.findIndex((list) => list.id === pathId);

            if (index === -1) {
                const owner = resolveListOwner(requestedOwner, member, names, null);
                const created: FilmListDefinition = {
                    id: assignListId(
                        owner,
                        input.name,
                        lists.map((list) => list.id)
                    ),
                    name: input.name,
                    owner,
                    description: input.description,
                    ranked: input.ranked,
                    // Stamped once, here, and never again: the club's wall dates
                    // the list by this, so a rename must not move it.
                    createdAt: timestamp(),
                    entries: input.entries,
                };
                // Creation order — the frontend renders lists in file order.
                lists.push(created);
                return {
                    commit: true,
                    next: lists,
                    message: `Add list: ${owner} — ${created.name}`,
                    result: { list: created, created: true },
                };
            }

            const existing = lists[index];
            if (existing.owner.toLowerCase() !== member.name.toLowerCase() && !member.admin) {
                throw forbidden(`"${existing.name}" belongs to ${existing.owner}.`);
            }

            // Defers to the stored owner when the body names nobody. An admin
            // editing someone else's list is routine and sends no `owner`, so
            // taking the caller's name here would reassign the list to them.
            const owner = resolveListOwner(requestedOwner, member, names, existing.owner);

            const updated: FilmListDefinition = {
                // Immutable: the id survives a rename, and an owner change is a
                // deliberate admin action rather than a side effect of the body.
                id: existing.id,
                name: input.name,
                owner,
                description: input.description,
                ranked: input.ranked,
                // Immutable for the same reason `id` is, and load-bearing in the
                // same way: it is what the wall orders the list by. A list made
                // before the field existed keeps having none — backfilling one
                // from an edit would date it to the edit.
                ...(existing.createdAt === undefined ? {} : { createdAt: existing.createdAt }),
                entries: input.entries,
            };
            lists[index] = updated;

            if (JSON.stringify(existing) === JSON.stringify(updated)) {
                return { commit: false, result: { list: updated, created: false, changed: false } };
            }

            return {
                commit: true,
                next: lists,
                message: `Update list: ${owner} — ${updated.name}`,
                result: { list: updated, created: false, changed: true },
            };
        }
    );
}

async function deleteList(env: Env, member: Member, listId: string): Promise<unknown> {
    return commitJson<FilmListDefinition[], unknown>(
        env,
        LISTS_PATH,
        EMPTY_LISTS,
        (current): CommitPlan<FilmListDefinition[], unknown> => {
            const index = current.findIndex((list) => list.id === listId);
            if (index === -1) throw notFound(`No list with id "${listId}".`);

            const target = current[index];
            if (target.owner.toLowerCase() !== member.name.toLowerCase() && !member.admin) {
                throw forbidden(`"${target.name}" belongs to ${target.owner}.`);
            }

            const lists = current.filter((_, i) => i !== index);
            return {
                commit: true,
                next: lists,
                message: `Delete list: ${target.owner} — ${target.name}`,
                result: { id: listId, deleted: true },
            };
        }
    );
}

// --- Trophies -----------------------------------------------------------

/**
 * Awards on one film, in the order the club gave them out.
 *
 * Sorted by `awardedAt` with `id` breaking ties, so the order is total and a
 * save never reshuffles rows it didn't touch — the same reasoning as
 * {@link sortWatched}, and for the same reason: a reordering in the diff that
 * isn't a change is noise in a file six people read.
 */
function sortTrophies(trophies: Trophy[]): Trophy[] {
    return [...trophies].sort((a, b) =>
        a.awardedAt === b.awardedAt
            ? a.id.localeCompare(b.id)
            : a.awardedAt.localeCompare(b.awardedAt)
    );
}

/** Rebuilds the file with film keys in a stable order, so diffs stay local. */
function sortedTrophies(files: TrophiesFile['films']): TrophiesFile['films'] {
    const next: TrophiesFile['films'] = {};
    for (const imdbId of Object.keys(files).sort()) next[imdbId] = files[imdbId];
    return next;
}

/** The stored fields, minus the provenance a no-op save shouldn't touch. */
function trophyUnchanged(existing: Trophy | undefined, input: TrophyInput): boolean {
    return (
        existing !== undefined &&
        existing.recipient === input.recipient &&
        existing.award === input.award &&
        existing.note === input.note
    );
}

/**
 * Hands a member an award for a club film, or edits one already given.
 *
 * The id in the path is a lookup key, exactly as it is for a list: an unmatched
 * one creates and the worker assigns the permanent id itself. Clients creating
 * should PUT to `/api/films/:imdbId/trophies/new`.
 *
 * Two things separate this from every other write here. The film must be a club
 * film — a trophy commemorates a screening, so unlike a watch-log entry it
 * cannot attach to something the club never saw. And the caller is writing about
 * *someone else*: `recipient` is data rather than an ownership claim, while
 * `awardedBy` — the field that does carry authority — is taken from the token
 * and never from the body.
 */
async function putTrophy(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string,
    pathId: string
): Promise<unknown> {
    const input = validateTrophyInput(await readBody(request), memberNames(env));

    await assertClubFilm(env, imdbId);

    return commitJson<TrophiesFile, unknown>(
        env,
        TROPHIES_PATH,
        EMPTY_TROPHIES,
        (current): CommitPlan<TrophiesFile, unknown> => {
            const films = { ...(current.films ?? {}) };
            const trophies = [...(films[imdbId] ?? [])];
            const index = trophies.findIndex((trophy) => trophy.id === pathId);
            const existing = index === -1 ? undefined : trophies[index];

            if (existing) assertMayEditTrophy(existing, member);
            else if (trophies.length >= LIMITS.trophiesPerFilm) {
                throw badRequest(`A film holds at most ${LIMITS.trophiesPerFilm} trophies.`);
            }

            if (trophyUnchanged(existing, input)) {
                return {
                    commit: false,
                    result: { trophy: existing, created: false, changed: false },
                };
            }

            const next: Trophy = {
                // An edit keeps its id and its author: the row is the same award
                // with its name spelled right, not a new one from whoever fixed it.
                id:
                    existing?.id ??
                    assignTrophyId(
                        input.recipient,
                        input.award,
                        trophies.map((t) => t.id)
                    ),
                recipient: input.recipient,
                award: input.award,
                note: input.note,
                awardedBy: existing?.awardedBy ?? member.name,
                awardedAt: existing?.awardedAt ?? timestamp(),
            };

            if (index === -1) trophies.push(next);
            else trophies[index] = next;
            films[imdbId] = sortTrophies(trophies);

            return {
                commit: true,
                next: { ...current, films: sortedTrophies(films) },
                message: `${existing ? 'Update' : 'Award'} trophy: ${next.award} to ${next.recipient} on ${imdbId}`,
                result: { trophy: next, created: index === -1, changed: true },
            };
        }
    );
}

/** Withdraws an award. Whoever gave it, or an admin — see `assertMayEditTrophy`. */
async function deleteTrophy(
    env: Env,
    member: Member,
    imdbId: string,
    trophyId: string
): Promise<unknown> {
    return commitJson<TrophiesFile, unknown>(
        env,
        TROPHIES_PATH,
        EMPTY_TROPHIES,
        (current): CommitPlan<TrophiesFile, unknown> => {
            const trophies = current.films?.[imdbId] ?? [];
            const existing = trophies.find((trophy) => trophy.id === trophyId);
            if (!existing) throw notFound(`No trophy "${trophyId}" on ${imdbId}.`);

            assertMayEditTrophy(existing, member);

            const remaining = trophies.filter((trophy) => trophy.id !== trophyId);
            const films = { ...current.films };
            // Drop the film key with its last award, so the file doesn't
            // accumulate empty arrays for films whose trophies were withdrawn.
            if (remaining.length === 0) delete films[imdbId];
            else films[imdbId] = remaining;

            return {
                commit: true,
                next: { ...current, films: sortedTrophies(films) },
                message: `Withdraw trophy: ${existing.award} from ${existing.recipient} on ${imdbId}`,
                result: { imdbID: imdbId, id: trophyId, deleted: true },
            };
        }
    );
}

// --- Profiles -----------------------------------------------------------

/**
 * Applies a validated patch to one member's `club.json` record.
 *
 * Field-level merge like every other write here, with one wrinkle: how a cleared
 * field is stored depends on whether `club.json` calls it optional. `title` and
 * `bio` are required strings the site renders unconditionally, so a cleared one
 * is blank. `url` and `interview` are optional and simply disappear — which is
 * how a member who never had either is already stored, and saves the site from
 * having to tell an absent link from a `null` one.
 *
 * No `updatedBy`/`updatedAt` is stamped, unlike a rating override. Those exist
 * there because two writers share the file; here the commit message is the whole
 * provenance, and inventing fields would put them in the bundle's `TeamMember`.
 */
function mergeProfile(existing: TeamMember, patch: ProfilePatch): TeamMember {
    const next: TeamMember = { ...existing };

    if (patch.title !== undefined) next.title = patch.title;
    if (patch.bio !== undefined) next.bio = patch.bio;
    if (patch.image !== undefined) next.image = patch.image ?? '';

    if (patch.url !== undefined) {
        if (patch.url === null) delete next.url;
        else next.url = patch.url;
    }
    if (patch.interview !== undefined) {
        if (patch.interview.length === 0) delete next.interview;
        else next.interview = patch.interview;
    }

    // Both banner fields follow the optional-field rule above, and their absent
    // state is the default: no `backdropMode` is `top-rated`, and no
    // `backdropFilms` is a selection the site falls back out of. A member who
    // switches back to top-rated keeps nothing behind.
    if (patch.backdropMode !== undefined) {
        if (patch.backdropMode === 'top-rated') delete next.backdropMode;
        else next.backdropMode = patch.backdropMode;
    }
    if (patch.backdropFilms !== undefined) {
        if (patch.backdropFilms.length === 0) delete next.backdropFilms;
        else next.backdropFilms = patch.backdropFilms;
    }
    // Optional too: absent is the name the retrospective makes for them.
    if (patch.teamName !== undefined) {
        if (patch.teamName === null) delete next.teamName;
        else next.teamName = patch.teamName;
    }

    return next;
}

/**
 * Applies a validated patch to one member's record and commits it.
 *
 * Shared by the two routes that write `club.json` — the profile form and an
 * avatar upload, which finishes by pointing `image` at the file it just
 * committed. Both need the same 404 on an unknown member and the same "changed
 * nothing, so don't spend a Pages build" check.
 */
async function commitProfile(env: Env, owner: string, patch: ProfilePatch): Promise<ProfileResult> {
    return commitJson<TeamMember[], ProfileResult>(
        env,
        CLUB_PATH,
        EMPTY_CLUB,
        (current): CommitPlan<TeamMember[], ProfileResult> => {
            const index = current.findIndex(
                (entry) => entry.name.toLowerCase() === owner.toLowerCase()
            );
            if (index === -1) {
                throw notFound(`${owner} has no profile in club.json.`);
            }

            const existing = current[index];
            const updated = mergeProfile(existing, patch);

            // Key order survives the spread, so this compares content rather
            // than shape — a save that changed nothing must not cost a commit
            // and the full Pages build behind it.
            if (JSON.stringify(existing) === JSON.stringify(updated)) {
                return { commit: false, result: { member: updated, changed: false } };
            }

            const members = [...current];
            members[index] = updated;

            return {
                commit: true,
                next: members,
                message: `Update profile: ${owner}`,
                result: { member: updated, changed: true },
            };
        }
    );
}

/** What both profile routes answer with: the stored record, and whether it moved. */
interface ProfileResult {
    member: TeamMember;
    changed: boolean;
}

/**
 * Edits the caller's own profile — their picture, their role line, their bio,
 * their link, and their interview.
 *
 * The worker cannot *create* a member, only edit one: an unknown owner is a 404
 * rather than a new record, for the same reason `PUT …/rating` refuses a film
 * the sheet doesn't know. `club.json` is the roster the entire site joins on,
 * and adding to it stays a repo edit.
 */
async function putProfile(request: Request, env: Env, member: Member): Promise<unknown> {
    const body = await readBody(request);
    const patch = validateProfilePatch(body);
    const owner = resolveOwner(
        (body as Record<string, unknown>).owner,
        member,
        memberNames(env),
        'profile'
    );

    return commitProfile(env, owner, patch);
}

/**
 * Takes a picture rather than a link to one, and puts it in the repo.
 *
 * The browser resizes the file and sends the bytes; the worker commits them to
 * `public/images/members/` and points the profile's `image` at the result.
 *
 * **Two commits, deliberately.** Writing both files atomically would need the
 * git tree API, and `deploy.yml`'s `cancel-in-progress` already collapses the
 * extra Pages build. The image is committed first so the profile never points at
 * a missing file; if the second commit fails, the only leftover is an
 * unreferenced image.
 */
async function putProfileImage(request: Request, env: Env, member: Member): Promise<unknown> {
    const body = await readBody(request, LIMITS.avatarBody);
    const upload = validateAvatarUpload(body);
    const owner = resolveOwner(
        (body as Record<string, unknown>).owner,
        member,
        memberNames(env),
        'profile'
    );

    const path = await memberImagePath(owner, upload.extension, upload.base64);
    const uploaded = await commitBinary(
        env,
        path,
        upload.base64,
        `Upload profile picture: ${owner}`
    );

    // `public/images/members/andy-1f4c….jpg` is served at `/images/members/…`,
    // which is the form `club.json` stores and the form the site renders.
    const image = path.replace(/^public/, '');
    const result = await commitProfile(env, owner, { image });

    return { ...result, image, uploaded };
}

// --- Responses ----------------------------------------------------------

/**
 * What every response write answers with: the whole thread as committed, so
 * the client can replace its copy rather than replay the change. `null` once
 * the last reaction or comment is gone.
 */
interface ThreadResult {
    threadId: string;
    thread: ResponseThread | null;
    changed: boolean;
}

/**
 * Refuses a write that adds to a thread whose log entry, screening, review, or
 * list doesn't exist.
 *
 * Only adding is checked. Taking a reaction or comment back still works after
 * the subject is gone, so nobody is stuck with words on a thread they can no
 * longer reach through the worker.
 */
async function assertThreadSubject(env: Env, target: ThreadTarget): Promise<void> {
    switch (target.kind) {
        case 'log': {
            // The thread id carries the owner as written, so it is matched
            // against the roster before it is allowed anywhere near a path.
            const owner = memberNames(env).find(
                (name) => name.toLowerCase() === target.owner.toLowerCase()
            );
            if (owner !== undefined) {
                const { data } = await readJson<WatchedEntry[]>(env, watchedPath(owner));
                if ((data ?? EMPTY_WATCHED).some((entry) => entry.imdbID === target.imdbId)) {
                    return;
                }
            }
            throw notFound(`${target.owner} hasn't logged ${target.imdbId}.`);
        }
        case 'club':
            return assertClubFilm(env, target.imdbId);
        case 'review': {
            const row = await fetchClubRating(env, target.imdbId, target.owner);
            if (row?.score != null || row?.blurb != null) return;
            throw notFound(`${target.owner} hasn't reviewed ${target.imdbId}.`);
        }
        case 'list':
            if (await findList(env, target.listId)) return;
            throw notFound(`No list "${target.listId}".`);
    }
}

const findList = async (env: Env, listId: string): Promise<FilmListDefinition | undefined> => {
    const { data } = await readJson<FilmListDefinition[]>(env, LISTS_PATH);
    return (data ?? EMPTY_LISTS).find((list) => list.id === listId);
};

/**
 * The member who may remove anyone's comment on a thread: whose log, review, or
 * list it is. Null for a screening, which is the club's, and for a list since
 * deleted.
 */
async function threadOwner(env: Env, target: ThreadTarget): Promise<string | null> {
    switch (target.kind) {
        case 'log':
        case 'review':
            return target.owner;
        case 'club':
            return null;
        case 'list':
            return (await findList(env, target.listId))?.owner ?? null;
    }
}

/**
 * Reactions in the picker's order rather than the order they were first left,
 * so two members reacting in a different order never reshuffles the diff.
 * A key with nobody left on it is dropped.
 */
function orderedReactions(reactions: ResponseThread['reactions']): ResponseThread['reactions'] {
    const next: ResponseThread['reactions'] = {};
    for (const key of REACTION_KEYS) {
        const who = reactions[key];
        if (who && who.length > 0) next[key] = who;
    }
    return next;
}

/**
 * Writes one thread back into the file, dropping it once it's empty and
 * keeping thread keys sorted so diffs stay local.
 */
function storeThread(
    current: ResponsesFile,
    threadId: string,
    thread: ResponseThread
): ResponsesFile {
    const threads = { ...(current.threads ?? {}) };
    if (Object.keys(thread.reactions).length === 0 && thread.comments.length === 0) {
        delete threads[threadId];
    } else {
        threads[threadId] = thread;
    }

    const sorted: ResponsesFile['threads'] = {};
    for (const id of Object.keys(threads).sort()) sorted[id] = threads[id];
    return { ...current, threads: sorted };
}

/**
 * `Jacob on Gabe's tt0046478`, `Jacob on screening tt0046478`, `Jacob on list
 * gabe-noir`: the part of every response commit message that names the row.
 */
const threadLabel = (member: Member, target: ThreadTarget): string => {
    switch (target.kind) {
        case 'log':
            return `${member.name} on ${target.owner}'s ${target.imdbId}`;
        case 'review':
            return `${member.name} on ${target.owner}'s review of ${target.imdbId}`;
        case 'club':
            return `${member.name} on screening ${target.imdbId}`;
        case 'list':
            return `${member.name} on list ${target.listId}`;
    }
};

/**
 * Leaves the caller's reaction on a thread. Idempotent: reacting twice is
 * a no-op rather than a second mark, and it costs no commit.
 *
 * Any member may react to any entry, their own included. Who reacted is taken
 * from the token; there is no `owner` to send, admin or not.
 */
async function putReaction(
    env: Env,
    member: Member,
    target: ThreadTarget,
    key: ReactionKey
): Promise<ThreadResult> {
    await assertThreadSubject(env, target);
    const { threadId } = target;

    return commitJson<ResponsesFile, ThreadResult>(
        env,
        RESPONSES_PATH,
        EMPTY_RESPONSES,
        (current): CommitPlan<ResponsesFile, ThreadResult> => {
            const thread = current.threads?.[threadId] ?? EMPTY_THREAD;
            const who = thread.reactions[key] ?? [];

            if (who.some((name) => name.toLowerCase() === member.name.toLowerCase())) {
                return { commit: false, result: { threadId, thread, changed: false } };
            }

            const next: ResponseThread = {
                ...thread,
                reactions: orderedReactions({ ...thread.reactions, [key]: [...who, member.name] }),
            };

            return {
                commit: true,
                next: storeThread(current, threadId, next),
                message: `React ${key}: ${threadLabel(member, target)} ${DEFER_DEPLOY}`,
                result: { threadId, thread: next, changed: true },
            };
        }
    );
}

/**
 * Takes the caller's reaction back. Removing one that isn't there is a no-op,
 * not a 404, so a toggle that fires twice can't fail on its second press.
 */
async function deleteReaction(
    env: Env,
    member: Member,
    target: ThreadTarget,
    key: ReactionKey
): Promise<ThreadResult> {
    const { threadId } = target;

    return commitJson<ResponsesFile, ThreadResult>(
        env,
        RESPONSES_PATH,
        EMPTY_RESPONSES,
        (current): CommitPlan<ResponsesFile, ThreadResult> => {
            const stored = current.threads?.[threadId];
            const who = stored?.reactions[key] ?? [];
            const remaining = who.filter(
                (name) => name.toLowerCase() !== member.name.toLowerCase()
            );

            if (!stored || remaining.length === who.length) {
                return {
                    commit: false,
                    result: { threadId, thread: stored ?? null, changed: false },
                };
            }

            const next: ResponseThread = {
                ...stored,
                reactions: orderedReactions({ ...stored.reactions, [key]: remaining }),
            };
            const file = storeThread(current, threadId, next);

            return {
                commit: true,
                next: file,
                message: `Unreact ${key}: ${threadLabel(member, target)} ${DEFER_DEPLOY}`,
                result: { threadId, thread: file.threads[threadId] ?? null, changed: true },
            };
        }
    );
}

/** A comment write's answer: the thread, plus the stored comment itself. */
interface CommentResult extends ThreadResult {
    comment: ResponseComment;
    created: boolean;
}

/**
 * Posts a comment on a thread, or edits one the caller already posted.
 *
 * The id in the path is a lookup key, as it is for a list or a trophy: an
 * unmatched one creates and the worker assigns the permanent id. Clients
 * posting should PUT to `/api/responses/:threadId/comments/new`.
 */
async function putComment(
    request: Request,
    env: Env,
    member: Member,
    target: ThreadTarget,
    pathId: string
): Promise<CommentResult> {
    const input = validateCommentInput(await readBody(request));
    await assertThreadSubject(env, target);
    const { threadId } = target;

    return commitJson<ResponsesFile, CommentResult>(
        env,
        RESPONSES_PATH,
        EMPTY_RESPONSES,
        (current): CommitPlan<ResponsesFile, CommentResult> => {
            const thread = current.threads?.[threadId] ?? EMPTY_THREAD;
            const comments = [...thread.comments];
            const index = comments.findIndex((comment) => comment.id === pathId);
            const existing = index === -1 ? undefined : comments[index];

            if (existing) {
                assertMayEditComment(existing, member);
                if (existing.body === input.body) {
                    return {
                        commit: false,
                        result: {
                            threadId,
                            thread,
                            comment: existing,
                            created: false,
                            changed: false,
                        },
                    };
                }
            } else if (comments.length >= LIMITS.commentsPerThread) {
                throw badRequest(`A thread holds at most ${LIMITS.commentsPerThread} comments.`);
            }

            const now = timestamp();
            const comment: ResponseComment = existing
                ? { ...existing, body: input.body, editedAt: now }
                : {
                      id: assignCommentId(
                          member.name,
                          now,
                          comments.map((c) => c.id)
                      ),
                      author: member.name,
                      body: input.body,
                      createdAt: now,
                      editedAt: null,
                  };

            // Appended, not sorted: the file is already oldest-first, and a new
            // comment is by definition the newest.
            if (existing) comments[index] = comment;
            else comments.push(comment);
            const next: ResponseThread = { ...thread, comments };

            return {
                commit: true,
                next: storeThread(current, threadId, next),
                message: `${existing ? 'Edit comment' : 'Comment'}: ${threadLabel(member, target)} ${DEFER_DEPLOY}`,
                result: { threadId, thread: next, comment, created: !existing, changed: true },
            };
        }
    );
}

/**
 * Removes a comment. Its author, the log's or list's owner, or an admin; see
 * `assertMayDeleteComment`.
 */
async function deleteComment(
    env: Env,
    member: Member,
    target: ThreadTarget,
    commentId: string
): Promise<ThreadResult & { id: string; deleted: boolean }> {
    const { threadId } = target;
    const owner = await threadOwner(env, target);

    return commitJson<ResponsesFile, ThreadResult & { id: string; deleted: boolean }>(
        env,
        RESPONSES_PATH,
        EMPTY_RESPONSES,
        (current) => {
            const stored = current.threads?.[threadId];
            const existing = stored?.comments.find((comment) => comment.id === commentId);
            if (!stored || !existing) throw notFound(`No comment "${commentId}" on that thread.`);

            assertMayDeleteComment(existing, owner, member);

            const next: ResponseThread = {
                ...stored,
                comments: stored.comments.filter((comment) => comment.id !== commentId),
            };
            const file = storeThread(current, threadId, next);
            const by = existing.author === member.name ? '' : ` (${existing.author}'s)`;

            return {
                commit: true,
                next: file,
                message: `Remove comment${by}: ${threadLabel(member, target)} ${DEFER_DEPLOY}`,
                result: {
                    threadId,
                    thread: file.threads[threadId] ?? null,
                    changed: true,
                    id: commentId,
                    deleted: true,
                },
            };
        }
    );
}

// --- Watch-alongs -------------------------------------------------------

/** KV keys for one member's drafts: `draft:<slug>:<imdbID>`. */
const draftPrefix = (member: Member): string => `draft:${slugify(member.name)}:`;

/** How long a draft backup is kept after its last save. */
const DRAFT_TTL_SECONDS = 30 * 24 * 60 * 60;

/** The draft namespace, or a 503 that tells the site to keep drafts on the device. */
function draftStore(env: Env): DraftNamespace {
    if (!env.WATCH_DRAFTS) {
        throw new HttpError(503, "Draft backup isn't set up on this server.");
    }
    return env.WATCH_DRAFTS;
}

interface DraftMeta {
    updatedAt: string | null;
    cues: number;
}

/** The caller's backed-up drafts, newest first, without their contents. */
async function listDrafts(env: Env, member: Member): Promise<unknown> {
    const prefix = draftPrefix(member);
    const listed = await draftStore(env).list<DraftMeta>({ prefix });
    const drafts = listed.keys
        .map((key) => ({
            imdbID: key.name.slice(prefix.length),
            updatedAt: key.metadata?.updatedAt ?? null,
            cues: key.metadata?.cues ?? 0,
        }))
        .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    return { drafts };
}

async function getDraft(env: Env, member: Member, imdbId: string): Promise<unknown> {
    const stored = await draftStore(env).get(`${draftPrefix(member)}${imdbId}`, 'json');
    return { draft: stored ?? null };
}

/**
 * Replaces one draft backup. The body is the client's draft, stored as is
 * (see `validateDraft`); the metadata is what the list above shows.
 */
async function putDraft(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string
): Promise<unknown> {
    const store = draftStore(env);
    const body = await readBody(request, WATCH_LIMITS.trackBody);
    const meta = validateDraft(body);
    const key = `${draftPrefix(member)}${imdbId}`;

    // Bound the namespace per member: a new key is refused once they have the
    // maximum, so a runaway client can't fill the account's storage.
    if ((await store.get(key)) === null) {
        const listed = await store.list({ prefix: draftPrefix(member) });
        if (listed.keys.length >= WATCH_LIMITS.drafts) {
            throw badRequest(`You can back up at most ${WATCH_LIMITS.drafts} drafts at once.`);
        }
    }

    const savedAt = timestamp();
    await store.put(key, JSON.stringify(body), {
        expirationTtl: DRAFT_TTL_SECONDS,
        metadata: { updatedAt: meta.updatedAt ?? savedAt, cues: meta.cues } satisfies DraftMeta,
    });
    return { imdbID: imdbId, savedAt };
}

async function deleteDraft(env: Env, member: Member, imdbId: string): Promise<unknown> {
    await draftStore(env).delete(`${draftPrefix(member)}${imdbId}`);
    return { imdbID: imdbId, deleted: true };
}

/** A member's picker settings (starred reactions, skin tone), kept beside their drafts. */
const prefsKey = (member: Member): string => `prefs:${slugify(member.name)}`;

async function getPrefs(env: Env, member: Member): Promise<unknown> {
    return { prefs: (await draftStore(env).get(prefsKey(member), 'json')) ?? null };
}

async function putPrefs(request: Request, env: Env, member: Member): Promise<unknown> {
    const store = draftStore(env);
    const prefs = validatePrefs(await readBody(request));
    await store.put(prefsKey(member), JSON.stringify(prefs));
    return { prefs };
}

/**
 * A watch-along may be published for a club film or for a film in the
 * member's own watch log, and for nothing else.
 */
async function assertWatchableFilm(env: Env, owner: string, imdbId: string): Promise<void> {
    if ((await fetchClubFilmIds(env)).has(imdbId)) return;
    const { data } = await readJson<WatchedEntry[]>(env, watchedPath(owner));
    if ((data ?? []).some((entry) => entry.imdbID === imdbId)) return;
    throw notFound(`${imdbId} isn't a club film or in ${owner}'s watch log.`);
}

/** The stored fields, minus the stamps a no-op republish shouldn't move. */
const trackContent = (track: WatchTrack | null): string =>
    track === null ? '' : JSON.stringify([track.startMark, track.source, track.note, track.cues]);

/**
 * Publishes the caller's track for a film, or replaces the one they published.
 *
 * Always the caller's own: there's no `owner`, admin or not, since a track is
 * someone's reactions in their own words. A successful publish also discards
 * the draft backup, which the published file now supersedes.
 */
async function putWatchAlong(
    request: Request,
    env: Env,
    member: Member,
    imdbId: string
): Promise<unknown> {
    const body = await readBody(request, WATCH_LIMITS.trackBody);
    const now = timestamp();
    const input = validateTrackInput(body, now);
    const owner = member.name;
    await assertWatchableFilm(env, owner, imdbId);

    const result = await commitJson<WatchTrack | null, unknown>(
        env,
        watchAlongPath(owner, imdbId),
        null,
        (existing): CommitPlan<WatchTrack | null, unknown> => {
            const next: WatchTrack = {
                imdbID: imdbId,
                member: owner,
                ...input,
                publishedAt: existing?.publishedAt ?? now,
                updatedAt: now,
            };
            if (existing && trackContent(existing) === trackContent(next)) {
                return {
                    commit: false,
                    result: { track: existing, created: false, changed: false },
                };
            }
            return {
                commit: true,
                next,
                message: `${existing ? 'Update' : 'Publish'} watch-along: ${owner} on ${imdbId}`,
                result: { track: next, created: !existing, changed: true },
            };
        }
    );

    if (env.WATCH_DRAFTS) {
        await env.WATCH_DRAFTS.delete(`${draftPrefix(member)}${imdbId}`).catch(() => undefined);
    }
    return result;
}

/** Takes a track down. Its member, or an admin with `?owner=`. */
async function deleteWatchAlong(
    env: Env,
    member: Member,
    imdbId: string,
    requestedOwner: string | null
): Promise<unknown> {
    const owner = resolveOwner(requestedOwner, member, memberNames(env), 'watch-alongs');
    const deleted = await deleteFile(
        env,
        watchAlongPath(owner, imdbId),
        `Remove watch-along: ${owner} on ${imdbId}`
    );
    if (!deleted) throw notFound(`${owner} has no watch-along of ${imdbId}.`);
    return { imdbID: imdbId, owner, deleted: true };
}

const EMPTY_CUSTOM_REACTIONS: CustomReactionsFile = { reactions: [] };

/**
 * Adds a picture to the club's reaction library: the image to
 * `public/images/reactions/`, then the record to `customReactions.json`. Two
 * commits in that order, for the reason an avatar upload gives.
 *
 * Uploading an image already in the caller's library returns that entry and
 * commits nothing.
 */
async function putCustomReaction(request: Request, env: Env, member: Member): Promise<unknown> {
    const body = await readBody(request, WATCH_LIMITS.reactionBody);
    const upload = validateCustomReactionUpload(body);
    const owner = member.name;

    const path = await reactionImagePath(owner, upload.extension, upload.base64);
    const image = path.replace(/^public/, '');
    const id = image.replace(/^\/images\/reactions\//, '').replace(/\.[a-z]+$/, '');

    // Checked before the image commit, so a member at the limit adds no file.
    const { data } = await readJson<CustomReactionsFile>(env, CUSTOM_REACTIONS_PATH);
    const library = data ?? EMPTY_CUSTOM_REACTIONS;
    const already = library.reactions.find((entry) => entry.id === id);
    if (already) return { reaction: already, created: false };
    if (
        library.reactions.filter((entry) => entry.owner === owner).length >=
        WATCH_LIMITS.customPerMember
    ) {
        throw badRequest(`You can have at most ${WATCH_LIMITS.customPerMember} custom reactions.`);
    }

    const uploaded = await commitBinary(env, path, upload.base64, `Upload reaction: ${owner}`);

    return commitJson<CustomReactionsFile, unknown>(
        env,
        CUSTOM_REACTIONS_PATH,
        EMPTY_CUSTOM_REACTIONS,
        (current): CommitPlan<CustomReactionsFile, unknown> => {
            const found = current.reactions.find((entry) => entry.id === id);
            if (found)
                return { commit: false, result: { reaction: found, created: false, uploaded } };
            const reaction: CustomReaction = {
                id,
                owner,
                label: upload.label,
                image,
                createdAt: timestamp(),
            };
            return {
                commit: true,
                next: { reactions: [...current.reactions, reaction] },
                message: `Add reaction: ${owner} (${upload.label})`,
                result: { reaction, created: true, uploaded },
            };
        }
    );
}

/**
 * Removes a reaction from the library: its uploader, or an admin. The image
 * stays in the repo, so tracks that used it go on drawing it.
 */
async function deleteCustomReaction(env: Env, member: Member, id: string): Promise<unknown> {
    return commitJson<CustomReactionsFile, unknown>(
        env,
        CUSTOM_REACTIONS_PATH,
        EMPTY_CUSTOM_REACTIONS,
        (current): CommitPlan<CustomReactionsFile, unknown> => {
            const found = current.reactions.find((entry) => entry.id === id);
            if (!found) throw notFound(`No custom reaction "${id}".`);
            if (found.owner !== member.name && !member.admin) {
                throw forbidden('Only whoever uploaded a reaction can remove it.');
            }
            return {
                commit: true,
                next: { reactions: current.reactions.filter((entry) => entry.id !== id) },
                message: `Remove reaction: ${found.owner} (${found.label})`,
                result: { id, deleted: true },
            };
        }
    );
}

// --- Routing ------------------------------------------------------------

/**
 * Resolves one request to a response body.
 *
 * Every route authenticates first — there is no unauthenticated surface here
 * beyond the CORS preflight. (The image proxy at {@link IMAGE_PROXY_PATH} and
 * the sign-in redirect at {@link SIGNIN_REDIRECT_PATH} are the exceptions, and
 * are answered before this is reached; see `imageProxy.ts` and
 * `signinRedirect.ts`.) Reads come from `main`, not the deployed bundle, so
 * the editor sees saves that haven't deployed yet.
 */
async function route(request: Request, env: Env): Promise<unknown> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const method = request.method;

    const member = await authenticate(request, env);

    if (path === '/api/session' && method === 'GET') {
        return { member: member.name, admin: member.admin };
    }

    if (path === '/api/overrides' && method === 'GET') {
        const { data } = await readJson<OverridesFile>(env, OVERRIDES_PATH);
        return data ?? EMPTY_OVERRIDES;
    }

    if (path === '/api/lists' && method === 'GET') {
        const { data } = await readJson<FilmListDefinition[]>(env, LISTS_PATH);
        return { lists: data ?? EMPTY_LISTS };
    }

    if (path === '/api/watched' && method === 'GET') {
        // Legacy, and unused by the site (see the worker README). Assembled
        // from the per-member files so it keeps answering in its old shape.
        const names = memberNames(env);
        const files = await Promise.all(
            names.map((name) => readJson<WatchedEntry[]>(env, watchedPath(name)))
        );
        const watched: WatchedLog = {};
        names.forEach((name, i) => {
            const entries = files[i].data;
            if (entries && entries.length > 0) watched[name] = entries;
        });
        return { watched };
    }

    if (path === '/api/club' && method === 'GET') {
        const { data } = await readJson<TeamMember[]>(env, CLUB_PATH);
        return { club: data ?? EMPTY_CLUB };
    }

    if (path === '/api/profile/image') {
        if (method === 'PUT') return putProfileImage(request, env, member);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    if (path === '/api/profile') {
        if (method === 'PUT') return putProfile(request, env, member);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    if (path === '/api/films/search' && method === 'GET') {
        const query = (url.searchParams.get('q') ?? '').trim();
        if (query.length < 2) throw badRequest('Search needs at least two characters.');
        // An id or IMDb link is the way out when a title search won't surface
        // the film: resolved directly, and an unknown id is just no results.
        const imdbId = parseImdbIdQuery(query);
        if (imdbId) {
            try {
                return { results: [await lookupFilm(env, imdbId)], total: 1 };
            } catch (error) {
                if (error instanceof HttpError && error.status === 404) {
                    return { results: [], total: 0 };
                }
                throw error;
            }
        }
        return searchFilms(env, query, validateSearchPage(url.searchParams.get('page')));
    }

    if (path === '/api/watch-drafts' && method === 'GET') return listDrafts(env, member);

    if (path === '/api/watch-prefs') {
        if (method === 'GET') return getPrefs(env, member);
        if (method === 'PUT') return putPrefs(request, env, member);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const draftMatch = /^\/api\/watch-drafts\/([^/]+)$/.exec(path);
    if (draftMatch) {
        const imdbId = validateImdbId(decodeURIComponent(draftMatch[1]), 'imdbId');
        if (method === 'GET') return getDraft(env, member, imdbId);
        if (method === 'PUT') return putDraft(request, env, member, imdbId);
        if (method === 'DELETE') return deleteDraft(env, member, imdbId);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const watchAlongMatch = /^\/api\/watchalongs\/([^/]+)$/.exec(path);
    if (watchAlongMatch) {
        const imdbId = validateImdbId(decodeURIComponent(watchAlongMatch[1]), 'imdbId');
        if (method === 'PUT') return putWatchAlong(request, env, member, imdbId);
        if (method === 'DELETE') {
            return deleteWatchAlong(env, member, imdbId, url.searchParams.get('owner'));
        }
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    if (path === '/api/reactions/custom') {
        if (method === 'PUT') return putCustomReaction(request, env, member);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const customMatch = /^\/api\/reactions\/custom\/([a-z0-9-]+)$/.exec(path);
    if (customMatch) {
        if (method === 'DELETE') return deleteCustomReaction(env, member, customMatch[1]);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const reactionMatch = /^\/api\/responses\/([^/]+)\/reactions\/([^/]+)$/.exec(path);
    if (reactionMatch) {
        const target = parseThreadId(decodeURIComponent(reactionMatch[1]), memberNames(env));
        const key = validateReactionKey(decodeURIComponent(reactionMatch[2]));
        if (method === 'PUT') return putReaction(env, member, target, key);
        if (method === 'DELETE') return deleteReaction(env, member, target, key);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const commentMatch = /^\/api\/responses\/([^/]+)\/comments\/([^/]+)$/.exec(path);
    if (commentMatch) {
        const target = parseThreadId(decodeURIComponent(commentMatch[1]), memberNames(env));
        const commentId = decodeURIComponent(commentMatch[2]);
        if (method === 'PUT') return putComment(request, env, member, target, commentId);
        if (method === 'DELETE') return deleteComment(env, member, target, commentId);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const trophyMatch = /^\/api\/films\/([^/]+)\/trophies\/([^/]+)$/.exec(path);
    if (trophyMatch) {
        const imdbId = validateImdbId(decodeURIComponent(trophyMatch[1]), 'imdbId');
        const trophyId = decodeURIComponent(trophyMatch[2]);
        if (method === 'PUT') return putTrophy(request, env, member, imdbId, trophyId);
        if (method === 'DELETE') return deleteTrophy(env, member, imdbId, trophyId);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const ratingMatch = /^\/api\/films\/([^/]+)\/rating$/.exec(path);
    if (ratingMatch) {
        const imdbId = validateImdbId(decodeURIComponent(ratingMatch[1]), 'imdbId');
        if (method === 'PUT') return putRating(request, env, member, imdbId);
        // The owner rides in the query for the same reason it does on a watch
        // log below: DELETE bodies are poorly supported by intermediaries.
        if (method === 'DELETE') {
            return deleteRating(env, member, imdbId, url.searchParams.get('owner'));
        }
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    // Below the two routes above, so `/rating` and `/trophies/…` match first.
    const filmMatch = /^\/api\/films\/([^/]+)$/.exec(path);
    if (filmMatch) {
        const imdbId = validateImdbId(decodeURIComponent(filmMatch[1]), 'imdbId');
        if (method === 'PUT') return putFilm(request, env, member, imdbId);
        if (method === 'DELETE') return deleteFilm(env, member, imdbId);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const watchedMatch = /^\/api\/watched\/([^/]+)$/.exec(path);
    if (watchedMatch) {
        const imdbId = validateImdbId(decodeURIComponent(watchedMatch[1]), 'imdbId');
        if (method === 'PUT') return putWatched(request, env, member, imdbId);
        // The owner rides in the query rather than a body: DELETE bodies are
        // poorly supported by intermediaries, and an admin acting for someone
        // else still has to name them.
        if (method === 'DELETE') {
            return deleteWatched(env, member, imdbId, url.searchParams.get('owner'));
        }
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    const listMatch = /^\/api\/lists\/([^/]+)$/.exec(path);
    if (listMatch) {
        const listId = decodeURIComponent(listMatch[1]);
        if (method === 'PUT') return putList(request, env, member, listId);
        if (method === 'DELETE') return deleteList(env, member, listId);
        throw new HttpError(405, `${method} not allowed on ${path}.`);
    }

    throw notFound(`No route for ${method} ${path}.`);
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        // Unauthenticated and credential-free, with CORS of its own; nothing
        // below applies to it.
        if (new URL(request.url).pathname === IMAGE_PROXY_PATH)
            return proxyImage(request, env.ALLOWED_ORIGIN || '');

        // Google's redirect-mode sign-in posts here as a top-level navigation,
        // not a fetch, so CORS and bearer auth don't apply; see the module.
        if (new URL(request.url).pathname === SIGNIN_REDIRECT_PATH)
            return signinRedirect(request, env.ALLOWED_ORIGIN || '');

        const cors = corsHeaders(request, env);

        if (request.method === 'OPTIONS') {
            // The preflight is unauthenticated by definition — browsers never
            // send the Authorization header on it.
            return new Response(null, { status: 204, headers: cors });
        }

        try {
            return json(await route(request, env), 200, cors);
        } catch (err) {
            if (err instanceof HttpError) {
                return json({ error: err.message }, err.status, cors);
            }
            // A path segment that isn't valid percent-encoding
            if (err instanceof URIError) {
                return json({ error: 'Malformed URL.' }, 400, cors);
            }
            // Anything else is a bug. Log it for `wrangler tail` and tell the
            // browser nothing that could leak repo, token, or path detail.
            console.error('Unhandled worker error:', err);
            return json({ error: 'Something went wrong saving that.' }, 500, cors);
        }
    },
};
