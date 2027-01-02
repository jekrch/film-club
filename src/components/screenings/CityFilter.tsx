import React from 'react';
import { motion } from 'framer-motion';
import Button from '../common/Button';
import { CITIES, type CityId } from '../../types/screenings';

const CHOICES: { id: CityId | null; label: string }[] = [
    { id: null, label: 'All' },
    ...(Object.keys(CITIES) as CityId[]).map((id) => ({ id, label: CITIES[id] })),
];

/** The city chips, with one highlight that slides to whichever is picked. */
const CityFilter: React.FC<{ city: CityId | null; onChange: (city: CityId | null) => void }> = ({
    city,
    onChange,
}) => (
    <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="City">
        {CHOICES.map(({ id, label }) => (
            <Button
                key={label}
                variant="chip"
                size="xs"
                active={city === id}
                aria-pressed={city === id}
                onClick={() => onChange(id)}
                // The sliding highlight stands in for the chip's own active fill.
                className={`relative isolate ${city === id ? '!border-transparent !bg-transparent' : ''}`}
            >
                {city === id && (
                    <motion.span
                        layoutId="screenings-city"
                        aria-hidden="true"
                        className="absolute -inset-px -z-10 border border-slate-400 bg-slate-700/50"
                        // Inline, so it isn't stretched while the highlight resizes.
                        style={{ borderRadius: 6 }}
                    />
                )}
                {label}
            </Button>
        ))}
    </div>
);

export default CityFilter;
