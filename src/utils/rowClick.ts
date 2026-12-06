import type React from 'react';

/**
 * Marks a region of a clickable row that handles its own clicks — an open
 * review, a comment thread, the details panel — so a click inside it never
 * also toggles the row.
 */
export const ROW_CLICK_IGNORE = 'data-row-click-ignore';

/** Whatever already does something when clicked, plus regions marked as their own. */
const OWN_CLICK = [
    'a',
    'button',
    'input',
    'textarea',
    'select',
    'label',
    'summary',
    'video',
    'iframe',
    '[role="button"]',
    '[role="link"]',
    '[role="dialog"]',
    '[contenteditable="true"]',
    `[${ROW_CLICK_IGNORE}]`,
].join(', ');

/**
 * True for a plain click on a large hit area's background: not on a control
 * inside it (the trailer, a link, a reaction), not with a modifier held, and
 * not the end of a drag that selected text, which is a reader copying a line
 * rather than asking for anything.
 *
 * A mouse convenience only. Every hit area this backs has a real button that
 * does the same thing, which is what keyboard and screen-reader users reach.
 */
export const isBackgroundClick = (event: React.MouseEvent<HTMLElement>): boolean => {
    if (event.defaultPrevented || event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;

    const target = event.target;
    if (!(target instanceof Element)) return false;
    // React bubbles a click through a portal to the component that rendered
    // it, so the trailer's player or a lightbox would otherwise count as a
    // click on the row it was opened from.
    if (!event.currentTarget.contains(target)) return false;
    const owner = target.closest(OWN_CLICK);
    // Only a control *inside* the hit area counts: one the area itself sits in
    // is somebody else's business.
    if (owner && owner !== event.currentTarget && event.currentTarget.contains(owner)) {
        return false;
    }

    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim() !== '') return false;

    return true;
};
