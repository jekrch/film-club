import React, { useEffect, useRef } from 'react';
import { useStill } from '../slideClock';

/**
 * Popcorn popping around a headline as it comes in: kernels puff open just
 * past either end of each of its lines, never over the words, hop a little (a
 * headline sits near the top of its slide, with no room above it), and tumble
 * away outward and down the slide's sides, clear of what arrives beneath.
 * However narrow the screen, a kernel only drifts as far as there's room
 * beside the words, so none is lost off the edge.
 * Drawn on a canvas as wide as the screen behind the headline, so it takes no
 * room. Nothing at all for reduced motion.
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
    /** Which end it pops from: -1 the left, 1 the right. */
    side: -1 | 1;
    /** Which of the headline's lines, 0–1 down them. */
    line: number;
    /** How far past the line's end, 0–1, and above or below its middle, in line heights. */
    out: number;
    off: number;
    /** How much of the room beside the line it drifts across as it falls, 0–1. */
    drift: number;
    vy: number;
    size: number;
    spin: number;
    shape: number;
}

const KERNEL_LIST: Kernel[] = (() => {
    const r = seeded(2026);
    return Array.from({ length: KERNELS }, (_, i) => ({
        at: FIRST_POP + (LAST_POP - FIRST_POP) * Math.sqrt(i / KERNELS) + (r() - 0.5) * 0.05,
        side: i % 2 ? 1 : -1,
        line: r(),
        out: r(),
        off: (r() - 0.5) * 0.6,
        drift: 0.2 + r() * 0.8,
        vy: -(140 + r() * 150),
        size: 30 + r() * 20,
        spin: (r() - 0.5) * 8,
        shape: i % SHAPES,
    }));
})();

/** The fastest a kernel drifts outward, in pixels per second, where there's room. */
const MAX_DRIFT = 220;

/** Seconds until a kernel launched upward at `vy` has fallen `FALL` below where it popped. */
const fallTime = (vy: number) => (-vy + Math.sqrt(vy * vy + 2 * GRAVITY * FALL)) / GRAVITY;

/** A kernel puffs open with an overshoot as it pops: its scale, `s` seconds in. */
const puff = (s: number) =>
    s < 0.1 ? 0.3 + (s / 0.1) * 0.9 : s < 0.2 ? 1.2 - ((s - 0.1) / 0.1) * 0.2 : 1;

interface PopcornPopsProps {
    /** The headline the kernels pop along. */
    headline: React.RefObject<HTMLElement | null>;
}

const PopcornPops: React.FC<PopcornPopsProps> = ({ headline }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const still = useStill();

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

        /** What of the canvas is on screen, across: it's as wide as the screen, give or take a scrollbar. */
        const visible = () => {
            const box = canvas.getBoundingClientRect();
            return {
                left: Math.max(0, -box.left),
                right: Math.min(width, document.documentElement.clientWidth - box.left),
            };
        };

        /** Each line of the words, on the canvas: the ends the kernels pop from. */
        const lines = () => {
            const box = canvas.getBoundingClientRect();
            const el = headline.current;
            if (!el) return [{ left: width / 2, right: width / 2, middle: height / 2, tall: 40 }];
            const range = document.createRange();
            range.selectNodeContents(el);
            const found: { left: number; right: number; top: number; bottom: number }[] = [];
            Array.from(range.getClientRects()).forEach((r) => {
                if (!r.width) return;
                const same = found.find((l) => Math.abs(l.top - r.top) < r.height / 2);
                if (same) {
                    same.left = Math.min(same.left, r.left);
                    same.right = Math.max(same.right, r.right);
                } else found.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
            });
            return found.map((l) => ({
                left: l.left - box.left,
                right: l.right - box.left,
                middle: (l.top + l.bottom) / 2 - box.top,
                tall: l.bottom - l.top,
            }));
        };

        let frame = 0;
        // Timed from the first frame drawn, on the frames' own clock.
        let start: number | null = null;
        const draw = (now: number) => {
            start ??= now;
            const t = (now - start) / 1000;
            ctx.clearRect(0, 0, width, height);
            const rows = lines();
            const screen = visible();
            // Smaller kernels on a phone, where there's less room beside the words.
            const scale = Math.min(1, Math.max(0.75, width / 900));
            let live = t < LAST_POP + 0.2;
            KERNEL_LIST.forEach((k) => {
                const s = t - k.at;
                if (s < 0) return;
                const dy = k.vy * s + (GRAVITY * s * s) / 2;
                if (dy > FALL) return;
                live = true;
                const row = rows[Math.min(rows.length - 1, Math.floor(k.line * rows.length))];
                if (!row) return;
                const size = k.size * scale;
                const end = k.side < 0 ? row.left : row.right;
                // The room between the line's end and the screen's edge, less a kernel.
                const room = Math.max(
                    0,
                    (k.side < 0 ? end - screen.left : screen.right - end) - size / 2
                );
                const start = Math.min(6 + size / 2 + k.out * 30 * scale, room * 0.35);
                const speed = Math.min(MAX_DRIFT, (room - start) / fallTime(k.vy)) * k.drift;
                const x = Math.min(
                    screen.right - size / 2,
                    Math.max(screen.left + size / 2, end + k.side * (start + speed * s))
                );
                const y = row.middle + k.off * row.tall + dy;
                const side = size * puff(s);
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
            className="pointer-events-none absolute left-1/2 -top-28 h-[calc(100%+31rem)] w-screen -translate-x-1/2"
            aria-hidden="true"
        />
    );
};

export default PopcornPops;
