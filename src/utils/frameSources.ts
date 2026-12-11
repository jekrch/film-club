import { Film, filmData } from '../types/film';
import { getFilmBackdrops } from './filmUtils';
import { MAX_SCORE } from './ratingEditUtils';

/**
 * What the background art on this site is drawn from.
 *
 * The frame system started out taking club films, which was enough while every
 * surface using it — the About banner, the almanac, a profile — was built out of
 * `films.json`. A member's list and watch log are not: most of what's on them
 * are films the club never watched, which have no `Film` record at all and only
 * a poster in the summary cache. This is the shape both kinds resolve to, so a
 * banner or a row doesn't care which side of that divide its art came from.
 */

/**
 * How an image wants to be framed. A still is already the right shape for a
 * wide panel; a poster is portrait and has to be zoomed hard to fill one, which
 * is a different number rather than a different code path.
 */
export type FrameImageKind = 'still' | 'poster';

export interface FrameImage {
    url: string;
    kind: FrameImageKind;
}

/** A film that can supply background art, and where a credit for it should link. */
export interface FrameSource {
    imdbID: string;
    title: string;
    /** Best first. Empty when the film has no artwork at all — callers skip it. */
    images: FrameImage[];
    /**
     * True when the film has a page on this site. A film the club never watched
     * doesn't, so its credit goes out to IMDb — the same rule the rows use for
     * their titles.
     */
    onSite: boolean;
    /**
     * How much more likely this film is to be drawn than one of weight 1, the
     * default. A collage is still a random cut of the collection; this only
     * tilts the draw, so a low weight makes a film rare rather than absent.
     */
    weight?: number;
}

/** A club film's own art: its scene stills, falling back to its poster. */
export const filmFrameSource = (film: Film): FrameSource => {
    const stills: FrameImage[] = getFilmBackdrops(film).map((url) => ({ url, kind: 'still' }));
    const poster: FrameImage[] =
        film.poster && !film.poster.includes('N/A') ? [{ url: film.poster, kind: 'poster' }] : [];

    return {
        imdbID: film.imdbID,
        title: film.title,
        images: [...stills, ...poster],
        onSite: true,
    };
};

export const toFrameSources = (films: Film[]): FrameSource[] => films.map(filmFrameSource);

let clubFilmsById: Map<string, Film> | null = null;

/**
 * The image a row about one club film washes behind itself — its first still,
 * else its poster — or null when the club never watched it or it has no art.
 * For rows that carry only an ID, such as a profile's divergent scores and
 * review excerpts.
 */
export const clubFilmFrameImage = (imdbID: string): FrameImage | null => {
    clubFilmsById ??= new Map(filmData.map((film) => [film.imdbID, film]));
    const film = clubFilmsById.get(imdbID);
    return film ? (filmFrameSource(film).images[0] ?? null) : null;
};

/**
 * A row on a list or a watch log, in the only terms the art cares about. Both
 * `ResolvedListEntry` and `ResolvedWatchedEntry` satisfy this structurally, so
 * neither module has to know about this one.
 */
export interface FrameSubject {
    imdbID: string;
    title: string | null;
    /**
     * The poster as resolved for display, which is already the member's own if
     * they set one. Nothing here has to know the difference — a resolver
     * decided which poster this film has, and this is that poster.
     */
    poster: string | null;
    /** The member's own image link, if they set one. */
    image?: string | null;
    /**
     * Scene art for a film the club never watched, from the summary cache.
     * A club film's own stills come off {@link clubFilm} instead, so only one of
     * the two is ever populated.
     */
    backdropImages?: string[];
    clubFilm?: Film;
}

/**
 * The art for one entry, in preference order: the member's own image, then the
 * film's stills — the club's if it watched it, the cache's if it didn't — then
 * the poster.
 *
 * The member's link wins outright — it is the whole point of the field, and the
 * one they'd have set precisely because they didn't like what was there. It is
 * treated as a still: someone picking a background image picks a wide one, and
 * over-zooming a frame they chose is worse than under-zooming a poster they
 * didn't.
 *
 * A cache film having stills at all is recent. Before that the only wide art on
 * this site belonged to club films, so every list row fell through to washing a
 * portrait poster across a wide frame — which is what the member's own image
 * field was mostly being used to fix.
 */
export const entryFrameSource = (entry: FrameSubject): FrameSource => {
    const images: FrameImage[] = [];
    const add = (url: string | null | undefined, kind: FrameImageKind) => {
        if (url && !url.includes('N/A') && !images.some((image) => image.url === url)) {
            images.push({ url, kind });
        }
    };

    add(entry.image, 'still');
    if (entry.clubFilm) getFilmBackdrops(entry.clubFilm).forEach((url) => add(url, 'still'));
    entry.backdropImages?.forEach((url) => add(url, 'still'));
    add(entry.poster, 'poster');

    return {
        imdbID: entry.imdbID,
        title: entry.title ?? 'Unknown film',
        images,
        onSite: entry.clubFilm !== undefined,
    };
};

/** The single image a row washes behind itself, or null when it has none. */
export const entryFrameImage = (entry: FrameSubject): FrameImage | null =>
    entryFrameSource(entry).images[0] ?? null;

/**
 * One image to stand for a whole set of entries — a list card on a profile,
 * which is a list rather than a film.
 *
 * Kind beats position: the best still anywhere on the list wins over the poster
 * of whatever happens to sit at rank 1. A member's own image is a still by
 * definition, so the picture they deliberately chose is the one that surfaces,
 * and a card that would otherwise wash a poster behind a stack of posters gets
 * something else to show instead. Within a kind, the given order decides.
 */
export const collectionFrameImage = (entries: FrameSubject[]): FrameImage | null => {
    const images = entries.flatMap((entry) => entryFrameSource(entry).images);
    return images.find((image) => image.kind === 'still') ?? images[0] ?? null;
};

/**
 * Rows of a log back to the point a film's draw weight has halved for age.
 * Counted in rows rather than days so a member who logs rarely still sees their
 * latest few up front instead of everything having decayed to the same floor.
 */
const RECENCY_HALF_LIFE = 10;

/** The weight age bottoms out at, so the oldest corner of a long log still turns up. */
const RECENCY_FLOOR = 0.05;

/**
 * Score points per doubling of the weight, around the scale's two-thirds mark:
 * on the 9-point scale a 9 draws four times as often as a 6, a 3 a quarter as
 * often. An unscored row counts as that midpoint, neither boosted nor buried.
 */
const SCORE_PIVOT = (MAX_SCORE * 2) / 3;
const SCORE_DOUBLING = MAX_SCORE / 6;

/**
 * Art for a member's watch log banner, tilted toward what they watched lately
 * and what they liked: a log is a diary, so its banner should look like this
 * month rather than a random page of it, and a film they gave a 9 is a better
 * face for it than one they gave a 3.
 *
 * `entries` must be most recent first, the order the log reads in.
 */
export const watchLogFrameSources = (
    entries: (FrameSubject & { score: number | null })[]
): FrameSource[] =>
    entries.map((entry, index) => {
        const recency = Math.max(0.5 ** (index / RECENCY_HALF_LIFE), RECENCY_FLOOR);
        const score = entry.score ?? SCORE_PIVOT;
        const liking = 2 ** ((score - SCORE_PIVOT) / SCORE_DOUBLING);
        return { ...entryFrameSource(entry), weight: recency * liking };
    });
