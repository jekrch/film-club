import React from 'react';

import { MAX_SCORE } from '../../utils/ratingEditUtils';

interface ScoreFigureProps {
    score: number;
    /** The club's `d` or `?` convention, set small after the number. */
    qualifier?: string | null;
    /** What the number is, for the tooltip: whose score, and what it counts toward. */
    title: string;
    /** The club average on a screening, a step larger than one member's score. */
    large?: boolean;
}

/**
 * A score as a figure in Gelasio's lining numerals, with the scale after it,
 * rather than a 12px mono chip: after the review, the score is what people look
 * for first, so it is the largest thing at a row's edge. Drawn in the page's
 * ink rather than the red-to-green ramp; the number says it on its own.
 *
 * Shared by the club's log and each member's own log, so a score reads the same
 * on both.
 */
const ScoreFigure: React.FC<ScoreFigureProps> = ({ score, qualifier, title, large = false }) => (
    <span className="inline-flex items-baseline" title={title}>
        <span
            className={`font-figures lining-nums tabular-nums leading-none text-slate-100 ${
                large ? 'text-[2.25rem] sm:text-[2.75rem]' : 'text-[1.625rem] sm:text-[2rem]'
            }`}
        >
            {score}
        </span>
        {qualifier && <span className="ml-0.5 text-xs text-slate-400">{qualifier}</span>}
        <span className="ml-0.5 text-xs text-slate-400">/{MAX_SCORE}</span>
    </span>
);

export default ScoreFigure;
