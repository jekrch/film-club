import { render, screen } from '@testing-library/react';
import TrailerButton from './TrailerButton';

describe('TrailerButton', () => {
    it('plays a YouTube trailer in place', () => {
        render(<TrailerButton trailerKey="dQw4w9WgXcQ" title="Naked" />);
        expect(screen.getByRole('button', { name: 'Play the Naked trailer' })).toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('links out to a Vimeo one', () => {
        render(<TrailerButton trailerKey="vimeo:1073807199" title="Remote Views" />);
        const link = screen.getByRole('link', { name: /Remote Views trailer on Vimeo/ });
        expect(link).toHaveAttribute('href', 'https://vimeo.com/1073807199');
        expect(link).toHaveAttribute('target', '_blank');
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
});
