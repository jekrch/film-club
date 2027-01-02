import React from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import Button from '../common/Button';

/** "3 more theaters", with a chevron that turns over as the rest unfolds. */
const MoreToggle: React.FC<{ open: boolean; onToggle: () => void; children: React.ReactNode }> = ({
    open,
    onToggle,
    children,
}) => (
    <Button size="xs" aria-expanded={open} onClick={onToggle}>
        {children}
        <ChevronDownIcon
            aria-hidden="true"
            className={`h-3 w-3 transition-transform duration-300 motion-reduce:transition-none ${
                open ? 'rotate-180' : ''
            }`}
        />
    </Button>
);

export default MoreToggle;
