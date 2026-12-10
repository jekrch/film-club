import React from 'react';
import { ChevronDownIcon } from '@heroicons/react/20/solid';

import Collapse from '../common/Collapse';
import ClosetPicksStrip from './ClosetPicksStrip';
import EntryPersonStrip from './EntryPersonStrip';
import FilmStills from './FilmStills';
import PlotParagraphs from './PlotParagraphs';
import type { Rating } from '../../types/film';
import type { EntryDetails } from '../../utils/entryDetails';

interface EntryDetailsToggleProps {
    isOpen: boolean;
    onToggle: () => void;
    /** Named in the button's label, so a page of these is navigable by screen reader. */
    title: string;
    /** The panel's `id`, tying the two together for assistive tech. */
    panelId: string;
    /**
     * Says "Details" beside the chevron. For a toggle standing on its own at the
     * foot of a card, where a bare chevron is easy to read past; the icon-only
     * one is for a toggle tucked in among the badges on a title line.
     */
    labeled?: boolean;
    /**
     * Called when a pointer comes over the control or focus reaches it, so the
     * row can start fetching what the panel will show before the click.
     */
    onPrefetch?: () => void;
    className?: string;
}

/**
 * The control that opens a row's panel.
 *
 * Exported separately from the panel because the two live in different cells of
 * a row's grid — the control belongs on the card, the panel spans the row
 * underneath it.
 */
export const EntryDetailsToggle: React.FC<EntryDetailsToggleProps> = ({
    isOpen,
    onToggle,
    title,
    panelId,
    labeled = false,
    onPrefetch,
    className = '',
}) => (
    <button
        type="button"
        onClick={onToggle}
        onPointerEnter={onPrefetch}
        onFocus={onPrefetch}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={isOpen ? `Hide details for ${title}` : `Show details for ${title}`}
        className={`flex flex-shrink-0 items-center rounded-md transition-colors ${
            // The labelled one is bare text: the word does the job the chip's
            // fill did, and a filled chip in the corner of every card outweighed
            // the badges it was meant to sit quieter than. It warms with the
            // card, as the row's date does, so it surfaces when the reader is
            // already looking at that row.
            labeled
                ? 'gap-0.5 py-0.5 pl-1.5 pr-0.5 text-xs text-slate-500 group-hover:text-slate-400 hover:text-slate-200!'
                : 'bg-white/[0.04] px-1.5 py-0.5 text-slate-400 ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.08] hover:text-slate-100'
        } ${className}`}
    >
        {labeled && <span aria-hidden="true">Details</span>}
        <ChevronDownIcon
            className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
        />
    </button>
);

/** What OMDB calls each source, and what a chip should say instead. */
const RATING_SOURCE_LABELS: Record<string, string> = {
    'Internet Movie Database': 'IMDb',
    'Rotten Tomatoes': 'Rotten Tomatoes',
    Metacritic: 'Metacritic',
};

/**
 * The external scores as chips, matching the film page's.
 *
 * The IMDb one links to the title page — the same target the row's own title
 * carries for a film the club never watched, which is where a reader goes next
 * anyway. The other two don't: OMDB gives a score, not a URL, and a guessed
 * Rotten Tomatoes slug is a 404 more often than it is a link.
 *
 * These are frozen at the moment CI fetched them; see the note on
 * `ListFilmSummary.ratings`.
 */
const EntryRatingChips: React.FC<{ ratings: Rating[]; imdbID: string }> = ({ ratings, imdbID }) => (
    <div className="flex flex-wrap gap-2">
        {ratings.map((rating) => {
            const label = RATING_SOURCE_LABELS[rating.source] ?? rating.source;
            const body = (
                <>
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        {label}
                    </span>
                    <span className="text-sm font-semibold text-slate-100">{rating.value}</span>
                </>
            );

            return rating.source === 'Internet Movie Database' ? (
                <a
                    key={rating.source}
                    href={`https://www.imdb.com/title/${imdbID}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-baseline gap-1.5 rounded-md bg-slate-700/60 px-2.5 py-1 ring-1 ring-amber-400/30 transition hover:bg-slate-600/60 hover:ring-amber-400/60"
                    title="View on IMDb"
                >
                    {body}
                </a>
            ) : (
                <span
                    key={rating.source}
                    className="inline-flex items-baseline gap-1.5 rounded-md bg-slate-700/60 px-2.5 py-1"
                    title={rating.source}
                >
                    {body}
                </span>
            );
        })}
    </div>
);

interface EntryDetailsPanelProps {
    details: EntryDetails;
    panelId: string;
    /**
     * Whether the row is asking for the panel. Rendered unconditionally by its
     * callers and given this instead, because a panel removed the instant it is
     * closed has no way to animate out — see `Collapse`.
     */
    open: boolean;
    /** The film's title, for the stills lightbox heading. */
    title: string;
    /** Where the IMDb chip points. */
    imdbID: string;
}

/**
 * What a row knows about the film, opened out under it: tagline, summary,
 * credits, scores, stills, cast, and the Criterion Closet guests who took it.
 *
 * This exists because most films on a list or in a watch log are ones the club
 * never watched, and those have no page on this site — the row was the whole of
 * what a reader got, and it said a title and a year. A club film's row can
 * expand too, from its own record, so the rows behave the same rather than one
 * kind having a chevron and the other not.
 *
 * Ordered the way someone deciding whether to watch something reads: what it
 * claims to be, what it is about, who made it, what it scored, then what it
 * looks like and who is in it.
 *
 * In the tree only while it is open, plus the moment it takes to close. It is
 * cheap, but a hundred collapsed rows carrying a hundred hidden cast strips and
 * stills is a lot of `<img>` tags for a browser to work out it needn't fetch —
 * and on the wall, where forty rows sit on one page, it would also be forty
 * hidden panels' worth of links in the tab order. The cost is that it has to
 * measure itself at each end of the gesture rather than transition between two
 * resting states; `Collapse` is the whole of that.
 */
const EntryDetailsPanel: React.FC<EntryDetailsPanelProps> = ({
    details,
    panelId,
    open,
    title,
    imdbID,
}) => (
    <Collapse
        open={open}
        id={panelId}
        innerClassName="mt-3 space-y-3 border-t border-slate-600/30 pt-3"
    >
        {/* The tagline is the film's own marketing voice, so it is set
                    apart from the summary rather than run into it. */}
        {details.tagline && (
            <p className="max-w-prose text-sm italic text-slate-400">{details.tagline}</p>
        )}

        {/* Held to a reading measure. A row is as wide as the page, and a
                    two-sentence synopsis set across the whole of it on a desktop
                    is one long line the eye has to travel end to end. */}
        {details.plot && (
            <div className="max-w-prose space-y-2">
                <PlotParagraphs
                    plot={details.plot}
                    className="text-sm leading-relaxed text-slate-300"
                    gapClassName=""
                />
            </div>
        )}

        {details.ratings.length > 0 && (
            <EntryRatingChips ratings={details.ratings} imdbID={imdbID} />
        )}

        {details.stills.length > 0 && <FilmStills images={details.stills} title={title} />}

        {/* Crew before cast, as the film pages have them: who made it,
                    then who is in it. */}
        <EntryPersonStrip title="Crew" people={details.crew} />
        <EntryPersonStrip title="Cast" people={details.cast} />

        {/* Last, as on the film page: what others made of it, after the film
                    itself. Draws nothing for a film no Closet guest has taken. */}
        <ClosetPicksStrip imdbId={imdbID} title={title} variant="panel" />
    </Collapse>
);

export default EntryDetailsPanel;
