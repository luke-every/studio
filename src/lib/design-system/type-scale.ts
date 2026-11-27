/**
 * The studio's type scale in pixels, as `tokens.css` has it: each size is `--fs-<size>` and the class `text-<size>`. Read by the canvas's panel (to offer the sizes as tokens) and
 * checked against the tokens and the Type page by scripts/check-design-system.mjs, so they can't differ.
 */
export const TYPE_SIZES = [11, 12, 14, 16, 18, 20, 24, 32, 48] as const;
