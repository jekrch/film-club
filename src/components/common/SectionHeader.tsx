import classNames from 'classnames';
import React from 'react';

interface SectionHeaderProps {
    title: React.ReactNode;
    /** Heading level. A page whose title is the `h1` heads its sections `h2`. */
    as?: 'h2' | 'h3' | 'h4';
    /**
     * Set at the far end of the rule: a count, an action link, a control. Style
     * plain text with `sectionMetaClass` so every section's counts read alike.
     */
    aside?: React.ReactNode;
    /** A line under the head saying what the section holds. */
    description?: React.ReactNode;
    /**
     * `sm` sets the title a step down, level with the nav's wordmark: for a page
     * whose sections sit under a large hero, as the home page's do, where the
     * full size competes with the site name.
     */
    size?: 'sm' | 'md';
    className?: string;
}

/**
 * The head's title on its own, for a page whose head row carries more than a
 * title, a rule and an aside (the log's filters) and so builds the row itself.
 */
export const sectionTitleClass = 'font-serif text-2xl italic text-slate-100';

const TITLE_SIZE = {
    sm: 'font-serif text-xl italic text-slate-100',
    md: sectionTitleClass,
} as const;

/** A section head's count or caption, as it sits in `aside`. */
export const sectionMetaClass =
    'whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.14em] text-slate-500';

/**
 * A section head's action link, as it sits in `aside`. Colour is the caller's,
 * so a link keeps the accent its kind of thing has elsewhere (amber for lists).
 */
export const sectionActionClass =
    'inline-flex items-center gap-1 whitespace-nowrap text-sm transition-colors';

/**
 * An editorial section head, as the profile's Interview section sets it: the
 * title in serif italic with a hairline ruled out to the right, and anything in
 * `aside` set past the rule's end.
 */
const SectionHeader: React.FC<SectionHeaderProps> = ({
    title,
    as: Heading = 'h3',
    aside,
    description,
    size = 'md',
    className,
}) => (
    <div className={classNames('mb-6', className)}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Heading className={TITLE_SIZE[size]}>{title}</Heading>
            <span className="h-px flex-grow self-center bg-slate-700/60" aria-hidden="true" />
            {aside && <div className="flex items-center gap-3 self-center">{aside}</div>}
        </div>
        {description && (
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-slate-400">{description}</p>
        )}
    </div>
);

export default SectionHeader;
