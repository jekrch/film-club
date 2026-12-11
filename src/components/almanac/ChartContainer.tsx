import React, { useState } from 'react';
import classNames from 'classnames';
import AccentCard from '../common/AccentCard';
import SectionHeader, { sectionMetaClass } from '../common/SectionHeader';

interface ChartContainerProps {
    children: React.ReactNode;
    /** Spacing/layout classes only — the surface comes from AccentCard. */
    className?: string;
    /**
     * The chart's title, set as the page's section head rather than drawn by
     * Highcharts, so every section on the almanac is headed alike.
     */
    title?: string;
    /** A short small-caps figure at the end of the title's rule ("24 countries"). */
    meta?: React.ReactNode;
    /** How to read the chart, under the head. */
    description?: React.ReactNode;
}

/**
 * Whether `title` has changed since the first render. The head's text replays
 * its swap-in only once the reader has switched charts: on page load it simply
 * appears with the rest of the page.
 */
const useHasSwapped = (title: string | undefined): boolean => {
    const [first] = useState(title);
    const [swapped, setSwapped] = useState(false);
    if (!swapped && title !== first) setSwapped(true);
    return swapped || title !== first;
};

const ChartContainer: React.FC<ChartContainerProps> = ({
    children,
    className,
    title,
    meta,
    description,
}) => {
    const swapped = useHasSwapped(title);
    // Keyed on the title, so each chart's head text is a fresh element and
    // replays the swap-in alongside the chart (see ChartSwap).
    const swap = (node: React.ReactNode, display: 'inline-block' | 'block') => (
        <span key={title} className={classNames(display, swapped && 'animate-swap-in')}>
            {node}
        </span>
    );

    return (
        <AccentCard className={className}>
            {title && (
                <SectionHeader
                    title={swap(title, 'inline-block')}
                    aside={
                        meta ? (
                            <span className={sectionMetaClass}>{swap(meta, 'inline-block')}</span>
                        ) : undefined
                    }
                    description={description ? swap(description, 'block') : undefined}
                    className="mb-5"
                />
            )}
            {children}
        </AccentCard>
    );
};

export default ChartContainer;
