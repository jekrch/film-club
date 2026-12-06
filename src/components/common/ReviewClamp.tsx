import React from 'react';

import CollapsibleContent from './CollapsableContent';

interface ReviewClampProps {
    children: React.ReactNode;
    /** Classes for the text itself: size, colour, `whitespace-pre-line`. */
    className?: string;
}

/**
 * A review held to four lines, its last lines fading into the page, with
 * "Continue reading" under it to open the rest in place.
 *
 * The fade eases in and out with the height rather than snapping on at the end
 * of a collapse (see `.clamp-fade`). `CollapsibleContent` measures, so the
 * toggle appears only on prose that is actually cut off.
 *
 * The toggle is dressed as the row's other quiet controls are (Details, React,
 * Comment): small, regular weight, slate-500, warming with the row. Set in
 * bright medium-weight ink it was louder than the review it belongs to, and
 * the fade already says there is more. The clamped text itself opens on a
 * click too, so the toggle doesn't have to be found; hovering the text lights
 * the toggle as the cue that it will.
 *
 * Shared by the club's log and each member's own log, so a review opens the
 * same way on both.
 */
const ReviewClamp: React.FC<ReviewClampProps> = ({ children, className = '' }) => (
    <CollapsibleContent
        lineClamp={4}
        fade
        expandOnClick
        buttonSize="sm"
        buttonTexts={{ more: 'Continue reading', less: 'Show less' }}
        buttonClassName="mt-1 font-normal! text-xs! text-slate-500! group-hover:text-slate-400! peer-hover:text-slate-200! hover:text-slate-200! [&>svg]:h-3.5 [&>svg]:w-3.5"
        className={className}
    >
        {children}
    </CollapsibleContent>
);

export default ReviewClamp;
