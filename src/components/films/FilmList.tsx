import React from 'react';
import { Film } from '../../types/film';
import FilmCard from './FilmCard';
import Button from '../common/Button';
import AllFilmsCard from './AllFilmsCard';
import SectionHeader from '../common/SectionHeader';
import { useViewSettings } from '../../contexts/ViewSettingsContext';
import { Squares2X2Icon, RectangleGroupIcon, PhotoIcon } from '@heroicons/react/24/outline';

import { Swiper, SwiperSlide } from 'swiper/react';
import { FreeMode, Scrollbar, Mousewheel } from 'swiper/modules'; // Import necessary modules
import 'swiper/css';
import 'swiper/css/free-mode';
import 'swiper/css/scrollbar';

interface FilmListProps {
    films: Film[];
    title?: string;
    appendAllFilmsCard?: boolean;
    layoutMode?: 'grid' | 'horizontal';
    hideSizeButtons?: boolean;
    /**
     * `section` heads the list like the page's other sections (see
     * SectionHeader), with the view buttons at the end of its rule. For a page
     * where the list is one section among several, such as a profile.
     */
    headingStyle?: 'default' | 'section';
    /** The section head's size, with `headingStyle="section"`; see SectionHeader. */
    headingSize?: 'sm' | 'md';
}

const FilmList: React.FC<FilmListProps> = ({
    films,
    title,
    appendAllFilmsCard = false,
    layoutMode = 'grid',
    hideSizeButtons = false,
    headingStyle = 'default',
    headingSize = 'md',
}) => {
    const { cardSize: contextCardSize, setCardSize } = useViewSettings();
    const actualCardSize = hideSizeButtons ? 'compact' : contextCardSize;
    const isCompact = actualCardSize === 'compact';
    const isPosterOnly = actualCardSize === 'poster';

    const iconClasses = 'w-5 h-5';

    // Adjust grid classes based on view mode
    const gridClasses = isPosterOnly
        ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6' // Fewer columns for larger posters
        : isCompact
          ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7'
          : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';
    const gapClass = isPosterOnly ? 'gap-3 md:gap-4' : isCompact ? 'gap-3 md:gap-4' : 'gap-6';
    const hasContent = films.length > 0 || appendAllFilmsCard;

    const sizeButtons = hideSizeButtons ? null : (
        <div className="flex items-center space-x-2">
            <Button
                onClick={() => setCardSize('compact')}
                variant="ghost"
                title="Compact View"
                aria-pressed={isCompact && !isPosterOnly}
                className={isCompact && !isPosterOnly ? 'text-white' : undefined}
            >
                <RectangleGroupIcon className={iconClasses} />
                <span className="sr-only">Compact View</span>
            </Button>
            <Button
                onClick={() => setCardSize('standard')}
                variant="ghost"
                title="Standard View"
                aria-pressed={!isCompact && !isPosterOnly}
                className={!isCompact && !isPosterOnly ? 'text-white' : undefined}
            >
                <Squares2X2Icon className={iconClasses} />
                <span className="sr-only">Standard View</span>
            </Button>
            <Button
                onClick={() => setCardSize('poster')}
                variant="ghost"
                title="Poster View"
                aria-pressed={isPosterOnly}
                className={isPosterOnly ? 'text-white' : undefined}
            >
                <PhotoIcon className={iconClasses} />
                <span className="sr-only">Poster View</span>
            </Button>
        </div>
    );

    return (
        <div className={headingStyle === 'section' ? undefined : 'py-4'}>
            {/* Header Section */}
            {headingStyle === 'section' ? (
                title && (
                    <SectionHeader as="h2" title={title} aside={sizeButtons} size={headingSize} />
                )
            ) : (
                <div className="flex justify-between items-center mb-4">
                    {title && <h2 className="text-lg font-bold text-slate-200 mr-3">{title}</h2>}
                    {sizeButtons}
                </div>
            )}

            {/* Film Content Section */}
            {!hasContent ? (
                <div className="text-center py-10">
                    <p className="text-slate-500">No films found.</p>
                </div>
            ) : layoutMode === 'horizontal' ? (
                // --- Horizontal Layout with Swiper ---
                <Swiper
                    modules={[FreeMode, Scrollbar, Mousewheel]} // Add modules
                    slidesPerView="auto" // Show as many slides as fit
                    spaceBetween={isPosterOnly ? 12 : 16} // Adjust space based on view mode
                    freeMode={true} // Enable free scrolling with momentum
                    scrollbar={{ draggable: true, hide: false }} // Optional: Add scrollbar
                    mousewheel={true} // Enable mousewheel control
                    className="pb-4 text-slate-200" // Add padding for scrollbar visibility
                >
                    {/* Map films to SwiperSlides */}
                    {films.map((film) => (
                        <SwiperSlide
                            key={film.imdbID}
                            style={{ width: 'auto' }}
                            className={isPosterOnly ? '!w-48 pb-6' : '!w-40 pb-6'}
                        >
                            {' '}
                            {/* Adjust slide width based on view mode */}
                            <FilmCard film={film} cardSize={isPosterOnly ? 'poster' : 'compact'} />
                        </SwiperSlide>
                    ))}
                    {/* Conditionally render AllFilmsCard */}
                    {appendAllFilmsCard && (
                        <SwiperSlide
                            style={{ width: 'auto' }}
                            className={isPosterOnly ? '!w-48' : '!w-36'}
                        >
                            {' '}
                            {/* Set slide width */}
                            <AllFilmsCard cardSize={actualCardSize} />
                        </SwiperSlide>
                    )}
                </Swiper>
            ) : (
                // --- Grid Layout (Default ---
                <div className={`grid ${gridClasses} ${gapClass}`}>
                    {/* ... grid items ... */}
                    {films.map((film) => (
                        <FilmCard key={film.imdbID} film={film} cardSize={actualCardSize} />
                    ))}
                    {appendAllFilmsCard && <AllFilmsCard cardSize={actualCardSize} />}
                </div>
            )}
        </div>
    );
};

export default FilmList;
