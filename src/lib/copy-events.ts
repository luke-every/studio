/** Told on the window when something about a prototype's copy requests changed here (lines taken, a comment sent), so every view of them reads again at once. */
export const COPY_CHANGED = "studio:copy:changed";
export const announceCopyChanged = () => window.dispatchEvent(new Event(COPY_CHANGED));
