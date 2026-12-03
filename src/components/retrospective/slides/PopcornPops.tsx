import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../../../utils/motion';

/**
 * Popcorn popping around a headline as it comes in: kernels puff open at
 * points just under the words, so as not to cover them, hop a little (a
 * headline sits near the top of its slide, with no room above it), and
 * tumble away beneath, out to either side. Drawn on a
 * canvas behind the headline, so it takes no room. Nothing at all for reduced
 * motion.
 */

/** When the popping starts and stops, in seconds; it quickens towards the end. */
const FIRST_POP = 0.15;
const LAST_POP = 1.3;
const KERNELS = 34;

/** Pixels per second squared. */
const GRAVITY = 1400;
/**
 * A kernel fades out as it falls: fully there until it has dropped `FADE_FROM`
 * pixels below where it popped, gone by `FALL`, easing in and out between.
 */
const FADE_FROM = 40;
const FALL = 300;

const smoothstep = (from: number, to: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

const SHAPES = 6;
const SPRITE = 96;

/** Repeatable randomness, so every reader sees the same popping. */
const seeded = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
};

/** One popped kernel, painted as a cluster of soft-lit puffs with a fleck of hull. */
const paintKernel = (shape: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SPRITE;
    const g = canvas.getContext('2d')!;
    const r = seeded(shape * 9973 + 11);
    const u = SPRITE / 100;
    const count = 5 + Math.floor(r() * 3);
    const lumps = Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + r() * 0.6;
        const out = i === 0 ? 0 : 13 + r() * 11;
        return {
            x: 50 + Math.cos(angle) * out,
            y: 50 + Math.sin(angle) * out * 0.85,
            radius: i === 0 ? 21 : 14 + r() * 8,
        };
    }).sort((a, b) => a.y - b.y);

    // A soft shadow where the puffs press together and underneath.
    g.filter = `blur(${3 * u}px)`;
    g.fillStyle = 'rgba(80,45,10,0.32)';
    lumps.forEach((l) => {
        g.beginPath();
        g.arc((l.x + 3) * u, (l.y + 5) * u, l.radius * u, 0, Math.PI * 2);
        g.fill();
    });
    g.filter = 'none';

    lumps.forEach((l) => {
        const [x, y, rr] = [l.x * u, l.y * u, l.radius * u];
        const lit = g.createRadialGradient(x - rr * 0.35, y - rr * 0.45, rr * 0.05, x, y, rr);
        lit.addColorStop(0, '#fffdf7');
        lit.addColorStop(0.45, '#fbf1dc');
        lit.addColorStop(0.8, '#efd9ac');
        lit.addColorStop(1, '#d9b47a');
        g.fillStyle = lit;
        g.beginPath();
        g.arc(x, y, rr, 0, Math.PI * 2);
        g.fill();
    });

    const hull = lumps[Math.floor(r() * lumps.length)];
    const [hx, hy] = [(hull.x + 6) * u, (hull.y + 8) * u];
    const toasted = g.createLinearGradient(hx - 6 * u, hy - 4 * u, hx + 6 * u, hy + 4 * u);
    toasted.addColorStop(0, '#f2b440');
    toasted.addColorStop(1, '#a8601a');
    g.fillStyle = toasted;
    g.beginPath();
    g.ellipse(hx, hy, 6 * u, 3.6 * u, r() * 3, 0, Math.PI * 2);
    g.fill();
    return canvas;
};

interface Kernel {
    at: number;
    /** Where along the headline it pops, 0–1, and how far above or below its middle. */
    along: number;
    off: number;
    vx: number;
    vy: number;
    size: number;
    spin: number;
    shape: number;
}

const KERNEL_LIST: Kernel[] = (() => {
    const r = seeded(2026);
    return Array.from({ length: KERNELS }, (_, i) => ({
        at: FIRST_POP + (LAST_POP - FIRST_POP) * Math.sqrt(i / KERNELS) + (r() - 0.5) * 0.05,
        along: r(),
        off: 0.4 + r() * 0.2,
        vx: (i % 2 ? 1 : -1) * (50 + r() * 190),
        vy: -(120 + r() * 130),
        size: 30 + r() * 20,
        spin: (r() - 0.5) * 8,
        shape: i % SHAPES,
    }));
})();

/** A kernel puffs open with an overshoot as it pops: its scale, `s` seconds in. */
const puff = (s: number) =>
    s < 0.1 ? 0.3 + (s / 0.1) * 0.9 : s < 0.2 ? 1.2 - ((s - 0.1) / 0.1) * 0.2 : 1;

interface PopcornPopsProps {
    /** The headline the kernels pop along. */
    headline: React.RefObject<HTMLElement | null>;
}

const PopcornPops: React.FC<PopcornPopsProps> = ({ headline }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const still = prefersReducedMotion();

    useEffect(() => {
        const canvas = canvasRef.current;
        if (still || !canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const sprites = Array.from({ length: SHAPES }, (_, s) => paintKernel(s));

        let width = 0;
        let height = 0;
        const fit = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            width = canvas.clientWidth;
            height = canvas.clientHeight;
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        fit();
        window.addEventListener('resize', fit);

        /** The words themselves, on the canvas: the span the kernels pop along. */
        const words = () => {
            const box = canvas.getBoundingClientRect();
            const el = headline.current;
            if (!el) return { left: 0, right: width, middle: height / 2, tall: 40 };
            const range = document.createRange();
            range.selectNodeContents(el);
            const text = range.getBoundingClientRect();
            return {
                left: text.left - box.left,
                right: text.right - box.left,
                middle: text.top - box.top + text.height / 2,
                tall: text.height,
            };
        };

        let frame = 0;
        // Timed from the first frame drawn, on the frames' own clock.
        let start: number | null = null;
        const draw = (now: number) => {
            start ??= now;
            const t = (now - start) / 1000;
            ctx.clearRect(0, 0, width, height);
            const span = words();
            let live = t < LAST_POP + 0.2;
            KERNEL_LIST.forEach((k) => {
                const s = t - k.at;
                if (s < 0) return;
                const dy = k.vy * s + (GRAVITY * s * s) / 2;
                if (dy > FALL) return;
                live = true;
                const x = span.left + k.along * (span.right - span.left) + k.vx * s;
                const y = span.middle + k.off * span.tall + dy;
                const side = k.size * puff(s);
                ctx.save();
                ctx.globalAlpha = Math.min(1, s * 25) * (1 - smoothstep(FADE_FROM, FALL, dy));
                ctx.translate(x, y);
                ctx.rotate(k.spin * s);
                ctx.drawImage(sprites[k.shape], -side / 2, -side / 2, side, side);
                ctx.restore();
            });
            if (live) frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', fit);
        };
    }, [still, headline]);

    if (still) return null;
    return (
        <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-x-0 -top-28 h-[calc(100%+31rem)] w-full"
            aria-hidden="true"
        />
    );
};

export default PopcornPops;
