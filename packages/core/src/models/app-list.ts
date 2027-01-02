/** One dApp of the site's `apps.json`, after the wallet has validated it. */
export interface ListedApp {
  /** An `https:` URL, as it opens. */
  url: string;
  name: string;
  /** An image data URL; absent when the entry has none or it couldn't be read. */
  icon?: string;
  /** A single-colour icon, drawn in the theme's foreground. */
  mono?: boolean;
}
