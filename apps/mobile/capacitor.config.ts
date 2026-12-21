import type { CapacitorConfig } from "@capacitor/cli";

// Code reaches users only through signed store releases, never a server URL.
const config: CapacitorConfig = {
  appId: "app.gleamwallet",
  appName: "Gleam",
  webDir: "dist",
  plugins: {
    // Off at startup. Screenshots stay possible until a screen that shows a secret turns it on (`adapters/secure-screen.ts`).
    PrivacyScreen: {
      enable: false,
      // iOS only. The screenshot block moves the window layer. That can break WKWebView touch and keyboard behaviour.
      preventScreenshots: false,
    },
    // Excluded from iCloud and device backups. The vault inside is already sealed. The database is not encrypted again.
    CapacitorSQLite: {
      iosDatabaseLocation: "Library/CapacitorDatabase",
      iosIsEncryption: false,
      androidIsEncryption: false,
    },
  },
};

export default config;
