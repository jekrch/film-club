import PopcornRating from '../common/PopcornRating';
import { Link } from 'react-router-dom';
import React from 'react';
import CollapsibleContent from '../common/CollapsableContent';
import Markdown from '../common/Markdown';
import RowFrameWash from '../common/RowFrameWash';
import { clubFilmFrameImage } from '../../utils/frameSources';

export interface ProfileReviewBlurb {
    filmId: string;
    filmTitle: string;
    filmPoster: string;
    blurb: string;
    score: number;
    watchDate?: string;
}

interface ProfileBlurbItemProps {
    blurbItem: ProfileReviewBlurb;
    maxRating: number;
}

const ProfileBlurbItem: React.FC<ProfileBlurbItemProps> = ({ blurbItem, maxRating }) => {
    return (
        // An open row with the film's art leaning into the room the excerpt
        // leaves on the right, as the log's reviews have it. `relative` is the
        // wash's doing; the row's contents are `relative` to paint over it.
        <div className="group relative flex items-stretch gap-4 py-5">
            <RowFrameWash image={clubFilmFrameImage(blurbItem.filmId)} variant="open" leanRight />
            <Link to={`/films/${blurbItem.filmId}`} className="relative flex-shrink-0 w-20 block">
                {' '}
                {/* Ensure Link can take full height */}
                <img
                    key={`poster-${blurbItem.filmId}`}
                    src={blurbItem.filmPoster}
                    alt={blurbItem.filmTitle}
                    className="w-full h-full object-cover rounded-md shadow-lg hover:opacity-80 transition-opacity"
                    onError={(e) => {
                        e.currentTarget.src = '/placeholder-poster.png';
                        e.currentTarget.onerror = null;
                    }}
                />
            </Link>

            <div className="relative flex-1 min-w-0 py-0.5">
                <div className="flex justify-between items-baseline mb-1 flex-wrap gap-x-2">
                    <div className="flex flex-col min-w-0 mr-2 flex-grow">
                        <Link to={`/films/${blurbItem.filmId}`} className="truncate">
                            <h5 className="text-md font-semibold text-slate-200 hover:text-blue-400 transition-colors">
                                {blurbItem.filmTitle}
                            </h5>
                        </Link>
                        {blurbItem.watchDate && (
                            <p className="mt-0.5 text-xs uppercase tracking-widest text-slate-500">
                                Watched {blurbItem.watchDate}
                            </p>
                        )}
                    </div>
                    {typeof blurbItem.score === 'number' && (
                        <PopcornRating
                            rating={blurbItem.score}
                            maxRating={maxRating}
                            size="small"
                            title={`${blurbItem.score}/${maxRating}`}
                            className="flex-shrink-0"
                        />
                    )}
                </div>

                <div className="mt-2 max-w-3xl border-l-2 border-slate-500/50 pl-3">
                    <CollapsibleContent
                        buttonSize="sm"
                        lineClamp={3}
                        className="text-sm italic leading-relaxed text-slate-300 [&_em]:not-italic"
                    >
                        <Markdown>{blurbItem.blurb}</Markdown>
                    </CollapsibleContent>
                </div>
            </div>
        </div>
    );
};

export default ProfileBlurbItem;
