// Every threshold the picture comparison uses, in one place (plan 3.6, 3.7,
// 3.11; SPEC Stage 5 decisions 96 and 100). Part E settles SENSITIVITY with
// the slider; the others are tuned on the answer key.

/**
 * The provisional default cut-off (plan 3.6): a pixel counts as changed when
 * its difference (decision 100: 0 identical, 1 black against white) is more
 * than this, a tenth of the way from black to white. Part E replaces it.
 */
export const SENSITIVITY = 0.1;

/** The merge distance is the larger of this many pixels and MERGE_SHARE of the shorter side (plan 3.7). */
export const MERGE_MIN_PX = 4;
export const MERGE_SHARE = 0.01;

/** An area needs at least this share of the picture's pixels changed, and at least one pixel (plan 3.7). */
export const MIN_AREA_SHARE = 0.000005;

/** A side of an area is plain when at least this share of its changed pixels match the ring's main colour (plan 3.7). */
export const PLAIN_SHARE = 0.95;

/** Above this many areas, one Area changed covers everything (SPEC decision 96). */
export const MAX_AREAS = 300;

/** Crops: the area box plus this padding, shrunk to at most this many pixels on the longest side (plan 3.11). */
export const CROP_PADDING_PX = 8;
export const CROP_MAX_SIDE_PX = 96;
