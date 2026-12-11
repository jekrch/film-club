/**
 * The laurel branch every award wreath is made of, shared by the retrospective's
 * trophy slides and the site's trophy sections (gilt in `GoldGradient`). Drawn
 * from a little geometry rather than traced from anyone's mark, so it reads as
 * "festival" without being any one festival's.
 */

export const round = (n: number): number => Math.round(n * 100) / 100;

/** A pointed leaf from `base` to `tip`, `width` across at its widest. */
export const leafPath = (base: [number, number], tip: [number, number], width: number): string => {
    const [bx, by] = base;
    const [tx, ty] = tip;
    const mx = (bx + tx) / 2;
    const my = (by + ty) / 2;
    const len = Math.hypot(tx - bx, ty - by) || 1;
    // Unit normal to the leaf's spine.
    const nx = -(ty - by) / len;
    const ny = (tx - bx) / len;
    const a = [round(mx + nx * width), round(my + ny * width)];
    const b = [round(mx - nx * width), round(my - ny * width)];
    return `M${round(bx)} ${round(by)}Q${a[0]} ${a[1]} ${round(tx)} ${round(ty)}Q${b[0]} ${b[1]} ${round(bx)} ${round(by)}Z`;
};

export interface LaurelSpec {
    /** The circle the stem bows along. */
    cx: number;
    cy: number;
    r: number;
    /** Where the stem starts (its foot, low) and ends (its tip, high), in degrees. */
    from: number;
    to: number;
    /** Outer leaves up the stem; inner leaves are one fewer. */
    leaves: number;
    /** Longest outer and inner leaf. */
    outer: number;
    inner: number;
    /** How far outer and inner leaves lean off the stem. */
    outerSpread: number;
    innerSpread: number;
    /** How much shorter a leaf at the tip is than one at the foot (0 to 1). */
    taper: number;
    /** Base of the ramp that keeps the lowest leaves short. */
    ramp: number;
    /** A leaf's half-width as a share of its length. */
    width: number;
    /** Where along each step the outer and inner leaves come off (0 to 1). */
    outerAt: number;
    innerAt: number;
    /** The leaf that finishes the tip: its length and half-width. */
    tipLength: number;
    tipWidth: number;
}

/**
 * One laurel branch: a stem bowed along an arc, leaves alternating outer and
 * inner up it and pointing towards the tip, smaller as they climb. Laid out as
 * the left branch of a pair; the right is the same branch mirrored.
 */
export const laurelBranch = (spec: LaurelSpec): { stem: string; leaves: string[] } => {
    const from = (spec.from * Math.PI) / 180;
    const to = (spec.to * Math.PI) / 180;
    const onArc = (theta: number): [number, number] => [
        spec.cx + spec.r * Math.cos(theta),
        spec.cy + spec.r * Math.sin(theta),
    ];

    const [x0, y0] = onArc(from);
    const [x1, y1] = onArc(to);
    const stem = `M${round(x0)} ${round(y0)}A${spec.r} ${spec.r} 0 0 1 ${round(x1)} ${round(y1)}`;

    /** One leaf off the stem at `t` (0 foot, 1 tip), on the outer (1) or inner (-1) side. */
    const leaf = (t: number, side: 1 | -1): string => {
        const theta = from + (to - from) * t;
        const [px, py] = onArc(theta);
        // Up the stem, and out from (or in towards) the arc's centre.
        const tangent: [number, number] = [-Math.sin(theta), Math.cos(theta)];
        const outward: [number, number] = [Math.cos(theta), Math.sin(theta)];
        // Inner leaves lie closer to the stem, so the wreath stays open in the middle.
        const spread = side > 0 ? spec.outerSpread : spec.innerSpread;
        const dx = tangent[0] + outward[0] * spread * side;
        const dy = tangent[1] + outward[1] * spread * side;
        const len = Math.hypot(dx, dy);
        // Fullest a little above the foot, tapering to the tip.
        const size =
            (side > 0 ? spec.outer : spec.inner) *
            (1 - spec.taper * t) *
            Math.min(1, spec.ramp + t * 2);
        const tip: [number, number] = [px + (dx / len) * size, py + (dy / len) * size];
        return leafPath([px, py], tip, size * spec.width);
    };

    const leaves: string[] = [];
    for (let i = 0; i < spec.leaves; i++) {
        // Outer and inner leaves alternate up the stem rather than pairing off.
        leaves.push(leaf((i + spec.outerAt) / spec.leaves, 1));
        if (i < spec.leaves - 1) {
            leaves.push(leaf((i + spec.innerAt) / spec.leaves, -1));
        }
    }
    // One last leaf to finish the tip.
    const up: [number, number] = [-Math.sin(to), Math.cos(to)];
    leaves.push(
        leafPath(
            [x1, y1],
            [x1 + up[0] * spec.tipLength, y1 + up[1] * spec.tipLength],
            spec.tipWidth
        )
    );

    return { stem, leaves };
};
