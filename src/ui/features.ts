/*
  features.ts: switches for the notebook features of the Journée Notebook.

  A feature that was not solid by 16:30 GMT on the day is turned off here instead of being
  half shipped; the rest of the board works without it. DESIGN_REPORT.md lists what is off.
*/
export const FEATURES = {
  /** A quick zig-zag over ink with the Pen erases what it covers. */
  scribbleToErase: true,
  /** Keep the pointer still 600 ms at the end of a shape: it becomes a clean line, polygon or ellipse. */
  holdToStraighten: true,
  /** The lasso: select ink, then move, resize, recolour, delete, duplicate or tidy it. */
  lasso: true,
  /** Pinch and Ctrl + wheel zoom on the sheet, 75 % to 200 %. */
  zoom: true,
  /** Notebook tabs: one page per exercise, plus pages the student adds. */
  tabs: true,
  /** Download a page or a whole course notebook as PDF (print view). */
  print: true,
  /** Après-midi A7: "Ask Kalima" on a lasso selection, the reply written on the sheet. */
  askOnSheet: true,
  /** Après-midi A8: dictation into the board (speech to math notation). */
  dictation: true,
} as const;
