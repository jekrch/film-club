import type { JSX } from 'react';
import { Link } from 'react-router-dom';

import { FaceStack } from './primitives';
import { useWatchAlongMembers } from '../../api/watchAlongData';

interface WatchAlongLinkProps {
    imdbID: string;
    /** Draw even when nobody has a track yet: on a film's own page, or the member's own log row. */
    always?: boolean;
    className?: string;
}

const PlayGlyph = ({ className }: { className: string }): JSX.Element => (
    <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        className={className}
        aria-hidden="true"
    >
        <circle cx="10" cy="10" r="7.25" />
        <path d="M8.5 7.25v5.5l4.25-2.75-4.25-2.75Z" fill="currentColor" stroke="none" />
    </svg>
);

/**
 * "Watch along", at the foot of a film's post. Two looks, so a track is
 * noticed at a glance and its absence isn't:
 *
 * - Somebody has a track: a pill, shaped like the reaction pills beside it,
 *   with the faces of whoever made one tucked into its right end. It opens
 *   their reactions to read through, with Watch along a tap away there.
 * - Nobody has (only drawn with `always`): bare, dim text, an invitation to
 *   record rather than something to watch.
 */
const WatchAlongLink = ({
    imdbID,
    always = false,
    className = '',
}: WatchAlongLinkProps): JSX.Element | null => {
    const members = useWatchAlongMembers(imdbID);
    if (members.length === 0 && !always) return null;

    if (members.length === 0) {
        return (
            <Link
                to={`/watch/${imdbID}`}
                title="Watch along: record your reactions in time with the film"
                className={`inline-flex h-6 flex-shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-slate-500 transition-colors hover:text-slate-200 ${className}`}
            >
                <PlayGlyph className="h-3.5 w-3.5" />
                Watch along
            </Link>
        );
    }

    // With reactions to read, the pill opens them, with Watch along a tap away.
    const label = `Reactions from ${members.join(', ')}`;
    return (
        <Link
            to={`/watch/${imdbID}/reactions`}
            title={label}
            aria-label={label}
            className={`group/watch inline-flex h-6 flex-shrink-0 items-center gap-1.5 rounded-full bg-white/[0.05] pl-2 ${members.length > 3 ? 'pr-2' : 'pr-1'} text-[11px] font-medium leading-none text-slate-200 ring-1 ring-inset ring-slate-500/50 transition-colors duration-150 hover:bg-white/[0.09] hover:text-white hover:ring-slate-400/60 ${className}`}
        >
            <PlayGlyph className="h-3.5 w-3.5 text-slate-300 transition-colors group-hover/watch:text-white" />
            Watch along
            <FaceStack
                members={members}
                max={3}
                size="h-[18px] w-[18px]"
                ring="ring-1 ring-offset-1 ring-offset-slate-900"
                overlap="-ml-1"
            />
        </Link>
    );
};

export default WatchAlongLink;
