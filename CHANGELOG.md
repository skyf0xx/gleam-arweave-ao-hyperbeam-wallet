# Changelog

What changed in each Gleam release, newest first. One release covers the
Chrome extension and the iOS and Android apps.

## v2.8.0 (2026-12-29)

### Added

- Sites can ask you to sign files of any size your browser can hold. Ledger and Keystone still sign small files only.

### Changed

- Gleam Uploader is now called Gleam Files in the dApp list.

### Security

- Security fixes.

## v2.7.0 (2026-12-26)

### Added

- Collectibles shows a preview of the page each name or reference opens.

## v2.6.0 (2026-12-25)

### Added

- New wallets come with a 24-word recovery phrase.
- Back up a new wallet with its phrase or a keyfile.

### Security

- Security fixes.

## v2.5.1 (2026-12-22)

### Added

- Gleam Uploader joins the dApp list.

### Changed

- Gleam shows references in the collectibles gallery, each with its link.
- Gleam shows an icon for each collectible without a picture.
- A name's or reference's title opens its page.

### Fixed

- Gleam shows a collection only by its own name.

## v2.5.0 (2026-12-22)

### Added

- Gleam imports Permaweb Standard Seeds recovery phrases.
- Gleam groups the accounts from one phrase in the wallet list.
- Collectibles lists the references your wallet controls.
- Gleam names the Ledger mode to switch to when the addresses differ.
- Clarification of Gleam Points rules.

### Changed

- Gleam marks lookalike tokens with a badge.

### Fixed

- Gleam says a timed-out AO send may have gone through.

### Security

- Gleam fixes several security issues.

## v2.4.1 (2026-12-12)

### Changed

- Gleam Build Factory opens at its permanent address.

## v2.4.0 (2026-12-12)

### Added

- Gleam Build Factory joins the dApp list.

### Changed

- The dApp list shows each app by its name.

### Fixed

- A long site address on the connect screen wraps to fit the screen.
- The approval screen keeps a token's id in view beside a long token name.
- Clicking Reject while a request is finishing shows the real outcome.

### Security

- Security fixes.

## v2.3.3 (2026-12-06)

### Added

- Each wallet's card shows its avatar as faint art in the corner.

## v2.3.2 (2026-12-06)

### Added

- In the extension, the globe button opens a list of dApps. You can hide it in Display settings.

### Fixed

- The price on the extension's icon keeps two decimals, so 2.00 no longer reads as "2".
- In the extension, the Wallets list and a wallet's card take less room.

### Security

- Security fixes.

## v2.3.1 (2026-12-05)

### Changed

- Short addresses show their first and last few characters in groups, like the whole address does.

### Fixed

- On a phone, the Wallets screen shows each wallet's full name, with its address on the line below.
- The active wallet's whole address lines up on its card.

## v2.3.0 (2026-12-04)

### Added

- The Wallets screen shows each wallet as a card in its own colour, with what it's worth. Your active wallet's card is open, with its whole address.
- Click a wallet's address to copy it.

### Changed

- A wallet's page opens on that wallet's card.

### Security

- Security fixes.

## v2.2.0 (2026-12-04)

### Added

- "Use Gleam here" now covers the whole site, so a dApp's game, trading and other pages use Gleam too.
- The first time a site's wallet button connects Gleam after you switch it, a small window says so. You can disconnect from there.
- Paralith Markets is in the dApp browser's list.

### Changed

- Importing a key and adding a hardware wallet each open on their own screen.
- Gleam calls an air-gapped wallet an air-gapped phone.
- Sites show their name without a leading "www.".

### Fixed

- On a site you switched to Gleam, a PermawebOS button now connects Gleam too.
- Home shows each token's change over the chart's time range.
- An AO token send shows as done only once the token confirms it.
- When Gleam locks, every screen shows the lock screen.
- A wallet a backup sync adds can sign after you unlock again.

## v2.1.0 (2026-12-02)

### Added

- In the browser, show the AR price, the AO price or your total value on the Gleam icon. Pick one in Settings, under Appearance.

### Changed

- Settings lists Network below Connected apps.

### Fixed

- Home shows a token's name, or its symbol when it has no name.

### Security

- Security fixes.

## v2.0.1 (2026-12-01)

### Changed

- Signing with a Keystone now shows one step at a time, as signing with a phone in Airgap mode does.
- The Airgap pairing screen is easier to follow, and "How pairing works" explains what pairing does.

### Fixed

- In Airgap mode, switching wallets no longer gets stuck until you reopen Gleam.
- A signing request now shows your balance and prices while your device is offline.
- The auto-lock choice is no longer oversized on phones.
- The I Was Here icon shows in its own colours in the dApp browser.

### Security

- Security fixes.

## v2.0.0 (2026-12-01)

### Added

- Airgap mode on iOS and Android. Keep a phone offline and use it to sign for Gleam in your browser by scanning QR codes.
- In the browser, add a phone in Airgap mode from Add wallet, under Use hardware. Gleam walks you through each signature step by step.
- The token info tab shows a token's total supply and description.
- Gleam asks you to agree to the Terms of Use once on each device.

### Changed

- The amount field groups digits as you type.
- Onboarding has shorter copy and clearer choices for bringing in a wallet you already have.

### Fixed

- Typing "." as the decimal point now works in languages that use "." to group digits.
- Gleam no longer saves a backup too large to restore.

### Security

- Security fixes.

## v1.56.2 (2026-11-28)

### Fixed

- Token amounts now show the number style of your language, like 10,000 in English or 10.000 in Spanish.
- Gleam now finds more of the tokens and collectibles your wallet holds, including some that were missing until you added them by hand.

## v1.56.1 (2026-11-27)

### Fixed

- Activity loads even when a gateway is slow to list your AO token transfers.
- Sends that went through no longer stay marked as sending when that happens.

### Upgrade notes

- The Android app now needs Android 10 or later.

## v1.56.0 (2026-11-27)

### Added

- In the app's browser, the address bar shows the site's name in bold. Hold the bar, or tap the info button, to see the full address.
- Editing the address starts from the page you're on.

### Fixed

- Activity and saved contacts load again for wallets that got some kinds of AO messages.
- When the main Arweave gateway can't load your activity, Gleam now tries a backup gateway that works.

## v1.54.2 (2026-11-27)

### Security

- On Android, the approval screen ignores taps made through another app's window.
- Security fixes.

## v1.54.1 (2026-11-25)

### Fixed

- The notice on the main screen now shows new Points invites for any of your wallets.

### Security

- Security fixes.

## v1.54.0 (2026-11-23)

### Added

- The Android app tells you when a new version is out.
- You can hide several tokens in a row, and each one asks you to confirm in place.

### Changed

- The dark theme is softer on the eyes.

### Fixed

- Saved balances no longer look faded while new ones load.

## v1.53.3 (2026-11-23)

### Changed

- Long addresses always split over two rows.
- The market colours setting is gone.

### Fixed

- The token drawer on the home screen slides smoothly and no longer bounces back.
- The send amount stays easy to read on phones.

### Security

- Nobody can remove your passkey after the wallet locks.
- A Permaweb Name shows only when two gateways agree on it.
- A token's decimals stay unknown until a second gateway confirms them, so a gateway can't fake an amount.
- Other security fixes.

## v1.53.2 (2026-11-22)

### Changed

- In the Silica theme, token rows lie flat and the chart is cleaner.
- The weather setting sits on one line under the theme.

### Fixed

- Swiping between the home tabs is easier.

## v1.53.1 (2026-11-22)

### Fixed

- Collectible images load faster, since the wallet now caches them.
- The chart and pending sends load faster.
- AO balances load more reliably.
- The loading bar shows only when you pull to refresh.
