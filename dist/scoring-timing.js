// Shared by simulation, mechanism animation, and the driver progress bar.
export const SCORING_TIMING={hatch:1.75,cargo:.85,hatchStroke:1.40,hatchRetract:.50};
export function hatchStrokeProgress(seconds){const t=Math.max(0,Math.min(1,seconds/SCORING_TIMING.hatchStroke));return t*t*(3-2*t);}
