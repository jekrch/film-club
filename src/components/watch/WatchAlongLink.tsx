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

/**
 * "Watch along", with the faces of the members who have a track, at the foot
 * of a film's post. Draws nothing when nobody has one, unless `always`.
 */
const WatchAlongLink = ({
    imdbID,
    always = false,
    className = '',
}: WatchAlongLinkProps): JSX.Element | null => {
    const members = useWatchAlongMembers(imdbID);
    if (members.length === 0 && !always) return null;

    return (
        <Link
            to={`/watch/${imdbID}`}
            title={
                members.length > 0
                    ? `Watch along with ${members.join(', ')}`
                    : 'Watch along: record your reactions in time with the film'
            }
            className={`inline-flex h-6 flex-shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-slate-400 transition-colors hover:text-slate-100 ${className}`}
        >
            <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                className="h-3.5 w-3.5"
                aria-hidden="true"
            >
                <circle cx="10" cy="10" r="7.25" />
                <path d="M8.5 7.25v5.5l4.25-2.75-4.25-2.75Z" fill="currentColor" stroke="none" />
            </svg>
            Watch along
            {members.length > 0 && <FaceStack members={members} max={3} size="h-4 w-4" />}
        </Link>
    );
};

export default WatchAlongLink;
