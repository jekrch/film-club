import React, { useState } from 'react';
import Button from '../common/Button';
import { useNavigate } from 'react-router-dom';
import { FilmIcon, ChevronDownIcon } from '@heroicons/react/24/outline';
import Collapse from '../common/Collapse';
import RowFrameWash from '../common/RowFrameWash';
import { clubFilmFrameImage } from '../../utils/frameSources';
import AccentCard from '../common/AccentCard';
import SectionHeader, { sectionMetaClass } from '../common/SectionHeader';
import { UnanimousScoresData } from '../../hooks/useUnanimousScores';

interface UnanimousScoresCardProps {
    unanimousScores: UnanimousScoresData[];
    totalCount: number;
}

const getScoreColorClass = (score: number): string => {
    if (score >= 9) return 'text-jade-200';
    if (score >= 7) return 'text-jade-300';
    if (score >= 5) return 'text-yellow-300';
    if (score >= 3) return 'text-orange-300';
    return 'text-red-300';
};

const stripLeadingArticle = (title: string): string => {
    return title.replace(/^(A |The )/i, '');
};

interface UnanimousScoreItemProps {
    data: UnanimousScoresData;
    isExpanded: boolean;
    onToggleExpand: (score: number, e: React.MouseEvent) => void;
    onFilmClick: (imdbID: string) => void;
}

const UnanimousScoreItem: React.FC<UnanimousScoreItemProps> = ({
    data,
    isExpanded,
    onToggleExpand,
    onFilmClick,
}) => {
    const { score, films, namesakeFilm } = data;
    const hasMore = films.length > 1;

    return (
        // The profile's film rows' shell (ControversialFilmItem): a quiet tile
        // with the film's still washed in from the right, brightening on hover.
        // `overflow-hidden` clips the wash to the tile's corners.
        <div className="overflow-hidden rounded-xl border border-slate-600/30 bg-slate-700/25 transition-colors duration-200 hover:border-blue-400/30">
            {/* The namesake row. The wash is its own, not the tile's, so it holds
                its crop when the tile opens out below. */}
            <div
                className="group relative flex cursor-pointer items-center gap-3.5 p-3 transition-colors duration-200 hover:bg-slate-700/20"
                onClick={() => onFilmClick(namesakeFilm.imdbID)}
                role="button"
                tabIndex={0}
                onKeyPress={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onFilmClick(namesakeFilm.imdbID);
                }}
                title={`View ${namesakeFilm.title}`}
            >
                <RowFrameWash image={clubFilmFrameImage(namesakeFilm.imdbID)} />

                {namesakeFilm.poster && namesakeFilm.poster !== 'N/A' ? (
                    <img
                        src={namesakeFilm.poster}
                        alt={`${namesakeFilm.title} poster`}
                        className="relative h-14 w-10 flex-shrink-0 rounded object-cover shadow-sm shadow-black/40 ring-1 ring-slate-600/40"
                    />
                ) : (
                    <div
                        className="relative flex h-14 w-10 flex-shrink-0 items-center justify-center rounded bg-slate-700/50"
                        aria-hidden="true"
                    >
                        <FilmIcon className="h-5 w-5 text-slate-500" />
                    </div>
                )}

                <div
                    className={`relative w-8 flex-shrink-0 text-center font-serif text-3xl leading-none tabular-nums ${getScoreColorClass(score)}`}
                >
                    {score}
                </div>

                <div className="relative min-w-0 flex-grow">
                    <p className="truncate text-sm font-medium text-slate-200 transition-colors group-hover:text-slate-100">
                        A "{stripLeadingArticle(namesakeFilm.title)}"
                    </p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-[0.14em] text-slate-500">
                        {namesakeFilm.year}
                        {hasMore && ` · ${films.length} films`}
                    </p>
                </div>

                {hasMore && (
                    <Button
                        onClick={(e) => onToggleExpand(score, e)}
                        variant="ghost"
                        size="xs"
                        className="relative flex-shrink-0"
                        title={isExpanded ? 'Collapse' : 'Show all films'}
                        aria-expanded={isExpanded}
                    >
                        <ChevronDownIcon
                            className={`h-4 w-4 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
                        />
                    </Button>
                )}
            </div>

            {/* Every film given the score, opened and closed on the site's
                collapse rather than snapping in. */}
            {hasMore && (
                <Collapse open={isExpanded}>
                    <div className="mx-3 space-y-1 border-t border-slate-700/60 py-2">
                        {films.map(({ film, watchDate }) => (
                            <div
                                key={film.imdbID}
                                className="flex cursor-pointer items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-slate-700/45"
                                onClick={() => onFilmClick(film.imdbID)}
                                role="button"
                                tabIndex={0}
                                onKeyPress={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ')
                                        onFilmClick(film.imdbID);
                                }}
                            >
                                {film.poster && film.poster !== 'N/A' ? (
                                    <img
                                        src={film.poster}
                                        alt={`${film.title} poster`}
                                        className="h-10 w-7 flex-shrink-0 rounded object-cover ring-1 ring-slate-600/40"
                                    />
                                ) : (
                                    <div className="flex h-10 w-7 flex-shrink-0 items-center justify-center rounded bg-slate-700/50">
                                        <FilmIcon className="h-3 w-3 text-slate-500" />
                                    </div>
                                )}
                                <p className="min-w-0 flex-grow truncate text-xs text-slate-300">
                                    {film.title}
                                </p>
                                {watchDate && (
                                    <span className="flex-shrink-0 text-[11px] uppercase tracking-[0.14em] tabular-nums text-slate-500">
                                        {watchDate.toLocaleDateString('en-US', {
                                            month: 'short',
                                            year: '2-digit',
                                        })}
                                    </span>
                                )}
                            </div>
                        ))}
                    </div>
                </Collapse>
            )}
        </div>
    );
};

const UnanimousScoresCard: React.FC<UnanimousScoresCardProps> = ({
    unanimousScores,
    totalCount,
}) => {
    const navigate = useNavigate();
    const [expandedScore, setExpandedScore] = useState<number | null>(null);

    const toggleExpanded = (score: number, e: React.MouseEvent) => {
        e.stopPropagation();
        setExpandedScore((prev) => (prev === score ? null : score));
    };

    const handleFilmClick = (imdbID: string) => {
        navigate(`/films/${imdbID}`);
    };

    if (unanimousScores.length === 0) {
        return (
            <AccentCard>
                <SectionHeader title="Unanimous Scores" />
                <p className="text-sm text-slate-400 italic text-center py-4">
                    No unanimous scores found yet. Keep watching!
                </p>
            </AccentCard>
        );
    }

    return (
        <AccentCard>
            <SectionHeader
                title="Unanimous Scores"
                description="When we all agree, the first film becomes the namesake for that score."
                aside={
                    <span className={sectionMetaClass}>
                        <span className="mr-1 font-serif text-sm normal-case tracking-normal tabular-nums text-slate-300">
                            {totalCount}
                        </span>
                        film{totalCount !== 1 ? 's' : ''}
                    </span>
                }
            />

            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {unanimousScores.map((data) => (
                    <UnanimousScoreItem
                        key={data.score}
                        data={data}
                        isExpanded={expandedScore === data.score}
                        onToggleExpand={toggleExpanded}
                        onFilmClick={handleFilmClick}
                    />
                ))}
            </div>
        </AccentCard>
    );
};

export default UnanimousScoresCard;
