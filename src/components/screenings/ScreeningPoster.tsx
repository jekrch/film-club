import React, { useState } from 'react';
import { FilmIcon } from '@heroicons/react/24/outline';

/** A film's poster, or a blank of the same size when there isn't one. */
const ScreeningPoster: React.FC<{ src?: string | null; className: string }> = ({
    src,
    className,
}) => {
    const [failed, setFailed] = useState(false);
    const frame = `${className} flex-shrink-0 rounded ring-1 ring-slate-600/40`;

    return src && src !== 'N/A' && !failed ? (
        <img
            src={src}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className={`${frame} object-cover`}
        />
    ) : (
        <span
            aria-hidden="true"
            className={`${frame} flex items-center justify-center bg-slate-700/50`}
        >
            <FilmIcon className="h-6 w-6 text-slate-500" />
        </span>
    );
};

export default ScreeningPoster;
