/** Limits for the lyrics column's width, as a percentage of the layout. */
export const MIN_EDITOR_PERCENT = 15;
export const MAX_EDITOR_PERCENT = 75;
/** Its width until someone drags the divider. */
export const DEFAULT_EDITOR_PERCENT = 30;

export const clampEditorPercent = (percent: number) =>
  Math.min(MAX_EDITOR_PERCENT, Math.max(MIN_EDITOR_PERCENT, percent));
