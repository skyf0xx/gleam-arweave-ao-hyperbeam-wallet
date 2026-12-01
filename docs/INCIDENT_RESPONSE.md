# Incident response

See [SECURITY.md](../SECURITY.md) for reporting and the
[threat model](THREAT_MODEL.md#attackers) for the attackers behind each
step.

One maintainer handles reports and incidents.

## Vulnerability reports

Reports stay private draft advisories in the repository's Security tab
until publication. The steps below are comments or edits on the
advisory.

1. **Acknowledge** the report and outline the next steps.
2. **Reproduce** it against the current release and `master`. Ask the
   reporter for missing details.
3. **Rate** it with the [severity levels](../SECURITY.md#severity).
   Tell the reporter the rating and why. Close reports that fail
   to reproduce or rate `none`, and give the reason.
4. **Fix** it on a branch, with a test that fails before the fix. Until
   the release ships, commit messages and the PR describe the behavior
   change and leave out the attack.
5. **Verify** the fix with the reporter before release, if they agree.
6. **Release** within the times in the
   [response policy](../SECURITY.md#response). Low fixes ship with
   the next release. Higher fixes get their own release when the next one
   would miss the times.
7. **Publish** the advisory with credit to the reporter. Low advisories
   publish once the fix merges, Medium and higher once the release is
   live. The summary names the affected users, their loss and the fixed
   version.
8. **Tell users** when they need to act, through the channels below.

## Incidents

Incidents are compromises of the systems Gleam runs or ships through. Bugs
in Gleam's code are vulnerability reports. Start with the steps for the
matching kind below, then follow [After incidents](#after-incidents).

### Malicious code in releases

A compromised dependency, Action or build reached users.

1. Stop the rollout:
   - Chrome: publish a fixed version to the Web Store, or unpublish the
     item if the fix takes more than a few hours.
   - Android: pull the APK from the download page and set
     `apps/site/latest.json` to the fixed version.
   - iOS: expire the TestFlight build.
2. Post a critical notice in `apps/site/announcements.json`. Open wallets
   pick it up within an hour.
3. If the code could have asked the wallet to sign while unlocked, tell
   users to move their funds to a new wallet. Unlocked keys can't be
   copied but can be used.
4. Find the entry point in:
   - The lockfile diff.
   - The Dependabot PR.
   - The workflow run and its attestation.

### Leaked signing keys and store credentials

This covers:

- The CRX signing key.
- The App Store Connect API key.
- The Play service account key.
- The Android upload keystore.
- The gleam-triage App key.

1. Revoke the key where it was issued:
   - Chrome Web Store developer dashboard.
   - App Store Connect → Integrations.
   - Google Cloud IAM.
   - Play Console's upload key reset.
   - GitHub App settings.
2. Check each store for builds or listing changes you didn't make.
3. Issue a new key and store it in the KeePassXC database.
4. Treat the machine it leaked from as compromised until an
   investigation clears it.

### Compromised GitHub accounts, repositories and CI

1. Revoke the account's sessions, SSH keys and tokens. Check its
   security log.
2. Compare `.github/allowed_signers`, the rulesets and the workflows
   with the last known-good commit.
3. Check that allowed keys signed all recent tags and that release zips
   match their attestations (`gh attestation verify`). Delete releases
   that fail, and warn users who installed them.

### Compromised website or DNS

gleamwallet.app can show announcements and send the wallet the site
messages listed in the threat model. It can't sign transactions.

1. Take the site down in Vercel, or point DNS at a static holding page.
2. Check Cloudflare for DNS changes and the Vercel project for deploys,
   members and environment changes.
3. Post on [x.com/gleam_wallet](https://x.com/gleam_wallet) that the
   site is untrusted until further notice. The site serves the in-wallet
   notice, so it can't carry this warning.

### Points server or database breaches

The database holds:

- Wallet addresses.
- Public keys.
- Device ids.
- Invite codes.
- Points balances.
- Scan attestations.

It does not hold private keys, passwords, emails or names.

1. Rotate `DATABASE_URL` and the server's `GITHUB_TOKEN` in Railway.
2. Read the Railway logs for the access. Check the tables for changed
   balances or awards.
3. Tell users which addresses and device ids were exposed. Both link a
   person's wallets.

## Telling people

| Channel | Reaches |
| --- | --- |
| A critical notice in `apps/site/announcements.json` | Open wallets, within an hour |
| The published GitHub advisory | dApp developers and repository watchers |
| The GitHub Release notes of the fixed version | Users verifying or updating by hand |
| [x.com/gleam_wallet](https://x.com/gleam_wallet) | Followers, and users when the site is down |

Notices name the incident, the affected users, the steps they take and
the fixed version. If the incident exposed personal information, check
whether the operator's privacy law requires reporting to a regulator.

## After incidents

1. Publish a write-up as an advisory or release note. It covers:
   - The incident.
   - How it was found.
   - The exposed data.
   - The changes.
2. Add a test or check that would have caught it.
3. Update [THREAT_MODEL.md](THREAT_MODEL.md) if an attacker, defense or
   limitation changed.
