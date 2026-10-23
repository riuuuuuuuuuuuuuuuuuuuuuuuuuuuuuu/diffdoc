// Every threshold the picture comparison uses, in one place (plan 3.6, 3.7,
// 3.11; SPEC Stage 5 decisions 96 and 100). Part E settles SENSITIVITY with
// the slider; the others are tuned on the answer key.

/**
 * The default cut-off (plan 3.6, SPEC decision 112): a pixel counts as changed when its difference
 * (decision 100: 0 identical, 1 black against white) is more than this, about an eighth of the way from
 * black to white. The lowest cut-off that gives no change on every leave-alone image pair and on all
 * three real photos re-saved by Pillow and by sharp is 21 / 255 (0.0824); this is that times 1.5, 31.5 / 255 to four places: cut-off byte round(31.49) = 31, so a
 * pixel is changed from difference byte 32 up, which is a difference of 31.5 / 255.
 */
export const SENSITIVITY = 0.1235;

/**
 * The slider's range for the cut-off (Part E, SPEC decisions 113 and 115): a twentieth of the way from black
 * to white, up to a half. Below about 0.05 a regroup of a 12 MP pair took 1.4 to 10.9 s.
 */
export const SENSITIVITY_MIN = 0.05;
export const SENSITIVITY_MAX = 0.5;

/** The merge distance is the larger of this many pixels and MERGE_SHARE of the shorter side (plan 3.7). */
export const MERGE_MIN_PX = 4;
export const MERGE_SHARE = 0.01;

/** An area needs at least this share of the picture's pixels changed, and at least one pixel (plan 3.7). */
export const MIN_AREA_SHARE = 0.000005;

/** A side of an area is plain when at least this share of its changed pixels match the ring's main colour (plan 3.7). */
export const PLAIN_SHARE = 0.95;

/** Above this many areas, one Area changed covers everything (SPEC decision 96). */
export const MAX_AREAS = 300;

/** Alignment works on brightness copies of at most this many pixels (plan 3.5, 3.8). */
export const ALIGN_COPY_PIXELS = 1_000_000;

/** A move is used only when it leaves at most this share of the changed pixels that no move leaves (plan 3.8). */
export const ALIGN_ACCEPT_SHARE = 0.5;

/** The refinement leaves out this share of the worst-matching pixels, so a real edit does not pull it (plan 3.8). */
export const ALIGN_TRIM_SHARE = 0.2;

/** No move wins over a found move when its trimmed error is at most this many times the move's (plan 3.8: the better fit wins). */
export const ALIGN_STILL_FIT = 1.1;

/** A move within this many pixels of no move at every corner is no move (plan 3.8: within 0.5 px at the corners). */
export const ALIGN_SAME_PX = 0.5;

/** Scale range: 1 / ALIGN_MAX_SCALE to ALIGN_MAX_SCALE, so 50% to 200% (plan 3.8). */
export const ALIGN_MAX_SCALE = 2;

/** Pictures narrower or lower than this are not aligned: too little to go on. */
export const ALIGN_MIN_SIDE_PX = 32;

/** Crops: the area box plus this padding, shrunk to at most this many pixels on the longest side (plan 3.11). */
export const CROP_PADDING_PX = 8;
export const CROP_MAX_SIDE_PX = 96;
