import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StreamButton from './StreamButton';
import type { StreamOption } from '../../utils/streamUrl';

const options: StreamOption[] = [
    { url: 'https://www.netflix.com/title/2', service: 'Netflix', kind: 'subscription', own: true },
    { url: 'https://tubitv.com/movies/1', service: 'Tubi', kind: 'free' },
    { url: 'https://tv.apple.com/x', service: 'Apple TV', kind: 'rent', price: '$3.99' },
];

describe('StreamButton', () => {
    it('says on the pill when something on the list is free', () => {
        render(<StreamButton options={options} title="Thief" />);
        expect(
            screen.getByRole('button', { name: /stream thief, free options/i })
        ).toHaveTextContent('Stream· Free');
    });

    it('leaves "Free" off when nothing is', () => {
        render(<StreamButton options={[options[2]]} title="Thief" />);
        expect(screen.getByRole('button', { name: 'Where to stream Thief' })).not.toHaveTextContent(
            'Free'
        );
    });

    it('opens a list of every service, marking cost and the member’s own link', () => {
        render(<StreamButton options={options} title="Thief" ownLabel="Gabe's link" />);
        fireEvent.click(screen.getByRole('button', { name: /where to stream thief/i }));

        const dialog = screen.getByRole('dialog');
        const links = within(dialog).getAllByRole('link');
        expect(links.map((link) => link.getAttribute('href'))).toEqual(options.map((o) => o.url));
        expect(links[0]).toHaveTextContent("NetflixGabe's linkSubscription");
        expect(links[1]).toHaveTextContent('TubiFree');
        expect(links[2]).toHaveTextContent('Apple TVRent $3.99');
        links.forEach((link) => expect(link).toHaveAttribute('target', '_blank'));
    });
});

describe('StreamButton loading the rest', () => {
    it('shows what it has at once, then the full list when it lands', async () => {
        const loadOptions = jest.fn().mockResolvedValue(options);
        render(<StreamButton options={[options[1]]} title="Thief" loadOptions={loadOptions} />);
        fireEvent.click(screen.getByRole('button', { name: /where to stream thief/i }));

        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getAllByRole('link')).toHaveLength(1);
        expect(await within(dialog).findByText('Apple TV')).toBeInTheDocument();
        expect(within(dialog).getAllByRole('link')).toHaveLength(3);
        expect(loadOptions).toHaveBeenCalledTimes(1);
    });

    it('keeps what it has when loading fails', async () => {
        const loadOptions = jest.fn().mockRejectedValue(new Error('offline'));
        render(<StreamButton options={[options[1]]} title="Thief" loadOptions={loadOptions} />);
        fireEvent.click(screen.getByRole('button', { name: /where to stream thief/i }));
        await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
        expect(within(screen.getByRole('dialog')).getAllByRole('link')).toHaveLength(1);
    });
});

describe('StreamButton art', () => {
    it('washes the film’s still behind the dialog, and nothing without one', () => {
        const { unmount } = render(
            <StreamButton
                options={options}
                title="Thief"
                image={{ url: 'https://img.example/still.jpg', kind: 'still' }}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /where to stream thief/i }));
        expect(document.querySelector('img[src="https://img.example/still.jpg"]')).not.toBeNull();
        unmount();

        render(<StreamButton options={options} title="Thief" />);
        fireEvent.click(screen.getByRole('button', { name: /where to stream thief/i }));
        expect(document.querySelector('img[src="https://img.example/still.jpg"]')).toBeNull();
    });
});
