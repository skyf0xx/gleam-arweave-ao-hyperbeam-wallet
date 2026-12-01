# How Gleam stores keys

**At rest:** Gleam encrypts keyfiles with AES-256-GCM under a key that
Argon2id derives from the password (`packages/core/src/signer/envelope.ts`).
Gleam binds ciphertexts to their wallet records.

**While unlocked:** Gleam imports keyfiles as non-extractable WebCrypto
keys. They exist only in memory. No key material reaches disk.
JavaScript may keep parsed copies of the decrypted JWK until garbage
collection.

- **Extension:** The keyring, an offscreen document, holds the keys.
  `chrome.storage.session` holds only addresses, public keys and which
  wallets are unlocked.
  - An extension page that listens for connections receives the
    keyring's signatures and plaintexts. No Gleam page listens. A
    compromised page is the "Compromised npm dependency" case in
    [Attackers](attackers.md).
- **App:** The runtime worker's heap holds the keys. The main thread
  asks the worker to sign or decrypt and can't reach the keys.

**Locking:** Lock, auto-lock, wallet removal and reset clear the keys, as
does browser startup in the extension. Opening Gleam's screens or
approving requests resets the timeout. Activity from connected sites
leaves the timeout running.

**Passkey (extension) and biometric (app) unlock** recover the vault
password, then follow the same flow as typing it.

**Hardware wallets** keep keys on the device. Gleam stores only public
keys and addresses. **Watch wallets** are addresses without keys, and Gleam rejects
their signing calls.

**Vault backup** is off until users turn it on. One file in the user's
cloud account holds:

- Wallets with their sealed keyfiles.
- Contacts.
- Added tokens.
- Saved sites.
- Settings.

A random backup key encrypts the file, and the vault password wraps that
key.
