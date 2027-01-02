import React, { useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { VenuePhoto } from '../../types/screenings';

/**
 * On a phone the photo is a band across the top of the panel, gone before the
 * films. From `sm` it fills the right, strongest beside the theater's name and
 * faint by the time it's behind the films. Two gradients there, kept only where
 * they overlap.
 */
const FADE_DOWN = 'linear-gradient(to bottom, black 20%, transparent 90%)';
const FADE_LEFT = [
    'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.3) 40%, black 85%)',
    'linear-gradient(to bottom, black 0%, black 20%, rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.15) 100%)',
].join(', ');

/** A venue's photo behind its panel. Place in a `relative` container. */
const VenueWash: React.FC<{ photo?: VenuePhoto }> = ({ photo }) => {
    const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
    const isSm = useMediaQuery('(min-width: 640px)');
    const fade = isSm ? FADE_LEFT : FADE_DOWN;
    if (!photo || state === 'failed') return null;

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 h-44 w-full overflow-hidden sm:h-full sm:w-3/5"
            style={{
                maskImage: fade,
                maskComposite: 'intersect',
                WebkitMaskImage: fade,
                WebkitMaskComposite: 'source-in',
            }}
        >
            <img
                src={photo.src}
                alt=""
                loading="lazy"
                decoding="async"
                onLoad={() => setState('loaded')}
                onError={() => setState('failed')}
                // One already in cache can finish before React attaches onLoad.
                ref={(node) => {
                    if (node?.complete && node.naturalWidth > 0) setState('loaded');
                }}
                style={{ objectPosition: photo.focus }}
                className={`h-full w-full object-cover transition-opacity duration-700 ease-out ${
                    state === 'loaded' ? 'opacity-50' : 'opacity-0'
                }`}
            />
        </div>
    );
};

export default VenueWash;
