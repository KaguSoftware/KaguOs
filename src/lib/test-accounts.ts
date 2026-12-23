/**
 * Limits on test-account screenshots, shared by the upload UI and the server
 * action (a `"use server"` module may only export async functions).
 *
 * Size, types and the thumbnail transform are the debug screenshots' own
 * (see debug-images.ts for why each is what it is): same bucket rules, same
 * renderer, no reason for the two to drift.
 */
export {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  THUMB_TRANSFORM,
} from "@/lib/debug-images";

export const MAX_TEST_ACCOUNT_IMAGES = 6;
export const TEST_ACCOUNTS_BUCKET = "test-accounts";
