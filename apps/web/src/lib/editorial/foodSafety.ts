/**
 * A STORAGE CLAIM IS NEVER SHOWN ALONE.
 *
 * Sources report how long a dish keeps without a refrigerator. That is a
 * record of what people say and do, and it is worth keeping. Read as advice
 * it can make somebody ill, so the page puts the safety rule beside it.
 */
const STORAGE_CLAIM =
  /without (?:an? |any )?refrigerat|not (?:be )?kept in the (?:refrigerator|fridge)|at room temperature for|natural preservative|\b(?:keeps?|lasts?)\b[^.]{0,40}\b(?:well|days|weeks|months)\b/i;

export const isStorageClaim = (text: string | null | undefined): boolean =>
  STORAGE_CLAIM.test(text ?? "");

export const STORAGE_SAFETY = {
  text: "This is what the source reports, not storage advice. Food-safety agencies say to refrigerate perishable food within two hours.",
  linkText: "FDA guidance",
  href: "https://www.fda.gov/food/buy-store-serve-safe-food/refrigerator-thermometers-cold-facts-about-food-safety",
} as const;
