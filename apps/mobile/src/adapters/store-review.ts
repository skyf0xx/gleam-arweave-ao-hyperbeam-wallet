import { registerPlugin } from "@capacitor/core";
import type { InAppReviewPlugin } from "@capacitor-community/in-app-review";
import type { StoreReviewPort } from "@gleam/app/src/app-platform/types.ts";

// Registered directly. The package's entry registers a web fallback that the wallet bundle should not carry.
// StoreKit and Play decide whether anything shows. Either way, the request resolves. App Store guideline 5.6.1 allows only this system prompt, never a link.
export function createStoreReview(): StoreReviewPort {
  const InAppReview = registerPlugin<InAppReviewPlugin>("InAppReview");
  return {
    opensPage: false,
    request: () => InAppReview.requestReview(),
  };
}
