import { registerPlugin } from "@capacitor/core";
import type { DappViewPlugin } from "./definitions";

export * from "./definitions";

// No web version. Every call rejects in the browser preview.
export const DappView = registerPlugin<DappViewPlugin>("DappView");
