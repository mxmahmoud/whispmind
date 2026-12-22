// The heights of the routine overlay, in pixels, in one place: the components take them from here and the test adds
// them up, so that a closed routine keeps fitting a 640 px dialog on desktop and one screen on a phone.

export const BAR = 56;
/**
 * One line of the summary sentence: it takes two on desktop and three on a phone at most. A routine whose sentence does
 * not fit even without what its rows say again gets one more.
 */
export const SENTENCE_LINE = 22;
export const SENTENCE_LINES = 2;
export const SENTENCE_LINES_PHONE = 3;
/** One line; what needs more words than that wraps. */
export const STATUS = 32;
export const TABS = 40;
export const TABS_PHONE = 44;
export const ROW = 48;
export const ROW_PHONE = 56;
/** The head of an open row, on both: its title alone, with 12 px under it before the first field. */
export const ROW_OPEN = 44;
export const ACTIONS = 60;
export const DIALOG_WIDTH = 640;
export const DIALOG_MAX = 640;
/** What a 390 x 844 phone shows between the browser's own bars. */
export const PHONE_VISIBLE = 664;
