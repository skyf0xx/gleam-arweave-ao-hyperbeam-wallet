import { browser } from "wxt/browser";
import { Keyring } from "@gleam/core/signer";
import { keepKeyringConnected } from "@/src/keyring/server";

// Stays open while a wallet is unlocked. Chrome stops the service worker when idle, but not this. The background closes it on lock.
keepKeyringConnected(browser.runtime, new Keyring());
