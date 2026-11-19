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

/**
 * The size of the area at which the plain-region rule stops deciding the label (SPEC decision 194).
 *
 * An area whose box is at most this share of the picture is a small area: it keeps the label it has
 * in the comparison at the default sensitivity, so the slider decides which pixels count as changed
 * and not what a small change is called. Above it the plain-region rule keeps deciding, as it is
 * right for a big smooth region (clear sky, a smooth slope).
 *
 * The number was measured, not guessed. The three scratch pairs whose label was wrong at Low have areas
 * of 0.10%, 0.46% and 1.54% of their picture (the answer key's own picture areas that keep the
 * plain-region rule's label at Low are 2.28% and up, and the biggest of the three is 1.54%), so the
 * limit is 2%: below it the three are small areas, above it the big smooth regions are untouched.
 */
export const SMALL_AREA_SHARE = 0.02;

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

/**
 * With different canvas sizes, a band this many pixels wide along each picture's edges is not compared (SPEC
 * decision 129): the frame line of a crop. Never more than EDGE_BAND_SHARE of the shortest side, rounded down.
 */
export const EDGE_BAND_PX = 4;
export const EDGE_BAND_SHARE = 0.02;

/** Pictures narrower or lower than this are not aligned: too little to go on. */
export const ALIGN_MIN_SIDE_PX = 32;

/**
 * Sharpness matching (SPEC decision 124), for pictures of different sizes with no accepted move: the fitted
 * blur's sigma, in frame (old picture) pixels, is searched from SHARPEN_SIGMA_MIN up, each step
 * SHARPEN_SIGMA_STEP times the last, to the cap: SHARPEN_SIGMA_CAP_FACTOR times the larger of 1 and the
 * frame pixels per new pixel (a new picture 4 times smaller can be 4 times softer in frame pixels).
 */
export const SHARPEN_SIGMA_MIN = 0.3;
export const SHARPEN_SIGMA_STEP = 1.2;
export const SHARPEN_SIGMA_CAP_FACTOR = 2;

/** The blur is used only when it cuts the fit's median ratio of changed pixels by at least this share. */
export const SHARPEN_GAIN = 0.1;

/** The fit looks at about this many frame pixels, in tiles spread over the frame, at full resolution. */
export const SHARPEN_FIT_PIXELS = 250_000;

/** A tile votes in the fit only when its sharper side has at least this much brightness detail (RMS levels of brightness minus its Gaussian(1) blur): flat sky cannot show a softness difference. */
export const SHARPEN_TILE_DETAIL = 2;

/**
 * Above this many frame pixels, pictures of different sizes are compared as before (no area average, no
 * sharpness matching): the copies kept for the slider would take the peak over the 700 MB of plan 3.5.
 * Measured: 679 MB at 36 MP, 742 MB at 40 MP (Node, the old side blurred, the worst case).
 */
export const SHARPEN_MAX_FRAME_PIXELS = 36_000_000;

/** Crops: the area box plus this padding, shrunk to at most this many pixels on the longest side (plan 3.11). */
export const CROP_PADDING_PX = 8;
export const CROP_MAX_SIDE_PX = 96;
