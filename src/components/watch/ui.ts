/**
 * The watch-along screen's small design system.
 *
 * The room is black and the chrome is neutral: white at a few strengths, never
 * the site's blue-tinted slate, so the film's still and the members' faces are
 * the only colour. One primary action per surface, in white. Everything else
 * is a quiet translucent fill or bare text.
 */

export const PRIMARY =
    'inline-flex items-center justify-center gap-2 rounded-full bg-white font-medium text-black transition-[background-color,transform] duration-150 hover:bg-white/90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-30';

export const SECONDARY =
    'inline-flex items-center justify-center gap-2 rounded-full bg-white/[0.08] text-white/90 transition-colors duration-150 hover:bg-white/[0.12] active:bg-white/[0.16] disabled:pointer-events-none disabled:opacity-30';

export const GHOST =
    'inline-flex items-center justify-center rounded-full text-white/55 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white disabled:pointer-events-none disabled:opacity-25';

export const FIELD =
    'rounded-xl border border-white/[0.08] bg-white/[0.05] text-white placeholder:text-white/30 transition-colors focus:border-white/25 focus:bg-white/[0.07] focus:outline-none';

export const CHIP = 'rounded-full px-3 py-1.5 text-[13px] transition-colors duration-150';
export const CHIP_ON = 'bg-white text-black';
export const CHIP_OFF = 'bg-white/[0.06] text-white/70 hover:bg-white/[0.1] hover:text-white';

/** A glass panel floating over the room: the dock, toasts, banners. */
export const GLASS = 'border border-white/[0.08] bg-neutral-900/70 backdrop-blur-xl';

export const LABEL = 'text-[13px] text-white/45';
