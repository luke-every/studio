/** Whether a server started at `at` belongs to an earlier day than `now`, by the clock on this Mac: the end of a day is when its servers are let go. */
export const fromEarlierDay = (at: number, now: number) => new Date(at).toDateString() !== new Date(now).toDateString();
