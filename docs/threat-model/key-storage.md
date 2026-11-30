# How Gleam stores keys

**At rest:** Gleam encrypts keyfiles with AES-256-GCM under a key that
Argon2id derives from the password (`packages/core/src/signer/envelope.ts`).
Each ciphertext is bound to its wallet record.

**While unlocked:** Gleam imports keyfiles as non-extractable WebCrypto
keys. They exist only in memory, and nothing key-related reaches disk.
JavaScript may keep parsed copies of the decrypted JWK until garbage
collection.

- **Extension:** The keyring, an offscreen document, holds the keys.
  `chrome.storage.session` holds only addresses, public keys and which
  wallets are unlocked.
  - What the keyring posts back (signatures and plaintexts) reaches every
    extension page listening for connections. No Gleam page listens. A
    compromised one is the "Compromised npm dependency" case in
    [Attackers](attackers.md).
- **App:** The runtime worker's heap holds the keys. The main thread can
  ask the worker to sign or decrypt, and has no path to keys.

**Locking:** Lock, auto-lock, wallet removal and reset clear the keys. So
does browser startup in the extension, as does a screen lock. Opening
Gleam's screens or approving requests resets the timeout, and activity
from connected sites doesn't.

**Passkey (extension) and biometric (app) unlock** recover the vault
password, then unlock as typing it does.

**Hardware wallets** keep keys on the device. Gleam stores only public
keys and addresses. **Watch wallets** have no keys, and Gleam rejects
their signing calls.

**Vault backup** is off until users turn it on. One file in the user's
cloud account holds wallets with their sealed keyfiles, contacts, added
tokens, saved sites and settings. A random backup key encrypts it, and
the vault password wraps that key.
