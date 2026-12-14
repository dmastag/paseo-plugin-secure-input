import { codePointLength } from "./text";
import { z } from "zod";
import { hasUnsafeCharacters } from "./sanitize";

// Zod 4.4 counts UTF-16 units. JSON Schema and later Zod count code points.
// Preserve the same wire limits on both releases, including astral symbols.
const unicodeLengths = z.string().max(1).safeParse("🔑").success;
export function boundedText(max: number, min = 0) {
  if (unicodeLengths) return min > 0 ? z.string().min(min).max(max) : z.string().max(max);
  return z.string().refine(value => {
    const length = codePointLength(value);
    return length >= min && length <= max;
  }, "text outside allowed length").meta({ maxLength: max, ...(min ? { minLength: min } : {}) });
}

/**
 * Text a human reads: at most `max` code points, at least `min` (none by default), and free of anything that hides,
 * reorders or restyles it. The one definition of that refinement; a caller that wants other words for the refusal gives
 * them, and one that wants a minimum on a schema it already built can still call `.min` on the result.
 */
export function shown(max: number, min = 0, message = "unsafe characters") {
  return boundedText(max, min).refine((value) => !hasUnsafeCharacters(value), message);
}
