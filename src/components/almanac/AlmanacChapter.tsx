import classNames from 'classnames';
import React, { useCallback } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

export interface AlmanacChapterInfo {
    /** The element id the contents scroll to. */
    id: string;
    numeral: string;
    title: string;
    /** A shorter name for the contents on a phone, where it has one line to fit. */
    shortTitle?: string;
}

interface AlmanacChapterProps {
    chapter: AlmanacChapterInfo;
    children: React.ReactNode;
}

/**
 * One of the almanac's chapters: a small-caps credit, numbered like a printed
 * almanac's parts and set like the hero's "The Almanac · Founded" line, over
 * the sections it holds. The sections are spaced by this stack, as the
 * profile's are, rather than by margins of their own.
 *
 * `scroll-mt` clears the sticky nav when the contents jump here.
 */
const AlmanacChapter: React.FC<AlmanacChapterProps> = ({ chapter, children }) => (
    <section id={chapter.id} aria-labelledby={`${chapter.id}-title`} className="scroll-mt-24">
        <div className="mb-6 flex items-center gap-3 sm:mb-8">
            <span className="font-serif text-base leading-none tabular-nums text-blue-300/80">
                {chapter.numeral}
            </span>
            <span className="h-px w-6 bg-blue-300/30" aria-hidden="true" />
            <h2
                id={`${chapter.id}-title`}
                className="text-[11px] font-medium uppercase tracking-[0.2em] text-blue-300/80"
            >
                {chapter.title}
            </h2>
        </div>
        <div className="space-y-12 sm:space-y-14">{children}</div>
    </section>
);

interface AlmanacContentsProps {
    chapters: AlmanacChapterInfo[];
    className?: string;
}

/**
 * The almanac's table of contents, under the hero: each chapter's numeral and
 * name, a jump to it on click.
 *
 * Buttons rather than `#id` links: the site runs on a hash router, where a
 * fragment link is a route change.
 */
export const AlmanacContents: React.FC<AlmanacContentsProps> = ({ chapters, className }) => {
    const jumpTo = useCallback((id: string) => {
        document.getElementById(id)?.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'start',
        });
    }, []);

    return (
        // One line under the hero, ruled out to the page edges like a section
        // head's rule, so it reads as the hero's index rather than a block of
        // its own. On a phone the rules and numerals drop away to keep it to
        // one line.
        <nav
            aria-label="Almanac contents"
            className={classNames('flex items-center gap-5', className)}
        >
            <span className="hidden h-px flex-1 bg-slate-700/60 sm:block" aria-hidden="true" />
            <ol className="scrollbar-none mx-auto flex min-w-0 items-baseline gap-x-3.5 overflow-x-auto whitespace-nowrap sm:mx-0 sm:gap-x-6">
                {chapters.map((chapter) => (
                    <li key={chapter.id}>
                        <button
                            type="button"
                            onClick={() => jumpTo(chapter.id)}
                            className="group inline-flex items-baseline gap-1.5 rounded-sm text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400 transition-colors duration-200 hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50 sm:text-[11px] sm:tracking-[0.16em]"
                        >
                            <span className="hidden font-serif text-[13px] normal-case tracking-normal tabular-nums text-slate-500 transition-colors duration-200 group-hover:text-blue-300 sm:inline">
                                {chapter.numeral}
                            </span>
                            {chapter.shortTitle ? (
                                <>
                                    <span className="sm:hidden">{chapter.shortTitle}</span>
                                    <span className="hidden sm:inline">{chapter.title}</span>
                                </>
                            ) : (
                                chapter.title
                            )}
                        </button>
                    </li>
                ))}
            </ol>
            <span className="hidden h-px flex-1 bg-slate-700/60 sm:block" aria-hidden="true" />
        </nav>
    );
};

export default AlmanacChapter;
