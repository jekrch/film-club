import React from 'react';

interface BoxSetToggleProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
}

/**
 * Whether films a closet guest took only inside a box set count, for the
 * profile's and the almanac's closet sections. A switch rather than a
 * checkbox, lettered like the site's chips; on, its track takes the indigo
 * those sections mark box sets in.
 *
 * Focus needs no style here: index.css outlines every <button> for the
 * keyboard.
 */
const BoxSetToggle: React.FC<BoxSetToggleProps> = ({ checked, onChange }) => (
    <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="group inline-flex items-center gap-2.5 rounded-full py-1 pl-1 pr-0.5 text-[10px] font-medium uppercase tracking-[0.14em] whitespace-nowrap"
    >
        <span
            className={`transition-colors duration-200 ${
                checked ? 'text-slate-300' : 'text-slate-500 group-hover:text-slate-300'
            }`}
        >
            Count box sets
        </span>
        <span
            className={`relative inline-flex h-4 w-7 flex-shrink-0 items-center rounded-full ring-1 ring-inset transition-[background-color,box-shadow] duration-[260ms] ${
                checked
                    ? 'bg-indigo-500/70 ring-indigo-300/40'
                    : 'bg-slate-800/80 ring-slate-600/80 group-hover:ring-slate-400/80'
            }`}
            aria-hidden="true"
        >
            <span
                className={`absolute left-0.5 h-3 w-3 rounded-full shadow-sm shadow-black/40 transition-[translate,background-color] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    checked ? 'translate-x-3 bg-white' : 'translate-x-0 bg-slate-400'
                }`}
            />
        </span>
    </button>
);

export default BoxSetToggle;
