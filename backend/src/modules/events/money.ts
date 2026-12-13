/**
 * Prices travel through the API as decimal amounts (19.99) but are stored and calculated as
 * whole minor units (1999 cents/paise). Integer arithmetic keeps totals such as
 * "price x tickets" exact; 0.29 * 100 is 28.999999999999996 in floating point.
 */
const MINOR_UNITS_PER_MAJOR = 100;

/** Tolerates the representation error of binary floats, never a real third decimal. */
const FLOAT_TOLERANCE = 1e-6;

export function toMinorUnits(amount: number): number {
  return Math.round(amount * MINOR_UNITS_PER_MAJOR);
}

export function fromMinorUnits(minorUnits: number): number {
  return minorUnits / MINOR_UNITS_PER_MAJOR;
}

/** True when the amount is a whole number of minor units (at most two decimal places). */
export function isWholeMinorUnits(amount: number): boolean {
  const scaled = amount * MINOR_UNITS_PER_MAJOR;
  return (
    Math.abs(scaled - Math.round(scaled)) < FLOAT_TOLERANCE &&
    Number.isSafeInteger(Math.round(scaled))
  );
}
