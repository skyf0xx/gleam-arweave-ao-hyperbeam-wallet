# Writing

These rules cover pull requests, commit messages, security advisories
and comments, whether a person or an agent writes them. Readers are smart but may not know the code. Use the
simplest words that keep the facts right.

- **Say what happens.** Write affirmative sentences: "gateways omit the
  decimals", "the cache keeps the value". Skip stacked negatives such as
  "when no gateway has no value" and contrasts such as "X, not Y".
- **Use active voice.** Say what a part does: "the cache keeps it", in
  place of "it is kept".
- **Use general subjects.** "Wallets", "Gateways" and "The cache" read
  better than "The wallet" at the start of every sentence.
- **Write one idea per sentence.** Split sentences that chain steps with
  "so", "and" or "then".
- **Keep it short and plain.** Aim for reading grade 6 to 8 and
  sentences of 15 to 20 words. Use simple verbs: uses, keeps, shows.
- **Explain the effect.** Say what changes and what it means for a user.
  Skip a step-by-step tour of the code.
- **Keep needed terms.** Keep code names and technical terms where the
  reader needs them, and explain the words around them simply. Leave
  code names out of comments to reporters.
- **Hedge once.** One "could" covers an uncertain outcome.
- **State what changed.** Say what happens, in place of how the system
  works or a list of what it does and doesn't do. Write "reports issues
  but won't block builds until the existing issues are fixed" in place
  of "reports issues and never fails the run".
- **Name the change once.** Say what was added or fixed, and stop.
  Leave out counts ("eight rules"), what it contains ("with two
  examples"), where it came from, and anything else the diff shows:
  file lists, job and step names, flags. A small change gets one or two
  short bullets.
- **Stop at the comma.** A clause after a comma that elaborates is
  padding. Cut it, or give a needed fact its own sentence. "Adds the
  rules, with two examples" becomes "Adds the rules".
- **Skip release-note phrases.** "Now covers", "introduces support for"
  and "provides coverage for" say little. Say what was added.
- **Skip what the reader doesn't need.** Leave out the purpose of a
  component unless the change depends on it. Leave out "X needs no
  change".
- **Use everyday words.** Write "reports issues" in place of "reports findings".
- **List only what exists.** Don't pad a sentence to three items so it
  sounds complete.
- **Cut the second sentence** that only explains the first.
- **Name the subject.** Write "the existing issues" in place of
  "these" or "those" when the subject is clear.
- **Shorter is fine.** Don't make every sentence complete, polished and
  explanatory. Engineers write short, slightly rough sentences, and
  readers trust them.

| Hard to read | Plain |
| --- | --- |
| The check reports agreed when no gateway confirmed any value. | Gateways omit the decimals. The check still reports "agreed". |
| A severity set above the draft's answers loses the attestation's points. | A report rated higher than it should be loses its scan points. |
| Adds an `android-lint` CI job that runs `lintRelease` only when `apps/mobile/` changes, as a report (`continue-on-error`) until findings are cleared. | Runs Android Lint in CI when `apps/mobile/` changes. It reports issues but won't block builds until the existing issues are fixed. |
| Ranks three handlers after the existing rows, which now cover approval, provider and backup. | Adds `approval.ts`, `provider.ts` and `backup.ts` to `security/audit-scope.txt`. |
| A private key never leaves the wallet. | Private keys remain within the wallet. |
| An offline phone signs. | Sign transactions on an offline phone. |
| `master` accepts changes only through pull requests. | Changes to `master` go through pull requests. |

## Code changes

PR descriptions and commit bodies use six kinds of sentence, and no others.
Code comments use them as the `code-comment-discipline` skill describes.

| To | Shape | Example |
| --- | --- | --- |
| Explain | Verb + object | Adds discount codes to checkout. |
| Explain | Verb + object + to + purpose | Retries failed saves to survive deploys. |
| Explain | Object + now + effect | Checkout now accepts discount codes. |
| Warn | Object + will + effect | The total will be negative. |
| Warn | Object + will + effect + if + cause | Checkout will fail if the code is empty. |
| Warn | Object + will + effect + without + missing thing | The line will render as a table row without a blank line above. |

- Write one sentence of 14 words at most.
- Use active voice.
- Leave out commas, dashes, colons, semicolons and brackets.
- Leave out "so", "because", "which", "but", "since" and "while".
- Name the thing. Don't start with "this" or "it".
- Say what the change does. Don't repeat what the code shows.
- Write nothing if the commit message already says it.
- Warn only when you're sure. Say what goes wrong and leave out the fix.

## Technical documentation

These rules apply to docs, security writing, advisories and PR text. Write
like an engineer explaining a boundary to another engineer in a review.

**Structure**

- **Lead with the rule or the condition.** Write "Flag this if…", "Users
  can…", "The wallet rejects…". Skip "X isn't a problem in itself. It
  becomes one if…".
- **Lead with context, then the object.** Open with what the reader can
  do or what happens, so a noun never arrives without its role. Write
  "Sign transactions on an offline phone", not "An offline phone signs".
- **Keep list items parallel.** Give the items in a list or table column
  the same grammatical form: all plural noun phrases, or all verbs.
- **One paragraph, one subject.** Split paragraphs longer than three
  sentences. Use bullets for platform differences and UI states. Group
  details by subject (Ledger, Keystone, mobile app).
- **Keep audit criteria in their own list.** Put each condition in its own
  bullet.
- **Keep code references apart.** Put paths and function names in
  parentheses or a closing line, and build no sentences around them.
- **End list items with a period.** Don't end them with a semicolon.
  Write "test only with wallets you own." in place of "test only with
  wallets you own;".
- **Use a colon after short labels.** Write "**Callers:** …".
- **Don't narrate the document.** Cut "Each entry gives…", "This section
  covers…" and "The following…". Name the subject.

**Specs and UX docs**

- **Start with the feature.** Open with what users see and why it
  matters. Skip dramatic openers and "The highest-stakes screen".
- **List sequences and categories.** Put request types, fields, steps,
  files, commands and examples in a list, one per line. Four or more
  items in a sentence is a list.
- **Write specifications, not prose.** Use a list where a spec is clearer
  than a paragraph. Keep requirements apart from implementation details.
- **Describe behaviour plainly.** Write "the window shows the SHA-256 hash",
  not "maximum clarity, no cleverness". Skip slogans and made-up phrases.
- **Name headings for the thing.** Skip metadata in headings and steps
  ("(Consequential; Irreversible for…)"). Give each qualifier its own
  sentence instead of stacking them with semicolons.
- **Skip design-speak and instructions to the reader.** Write "The primary
  button is 'Sign and send'", not "One primary action". Write "It opens
  with the consequence", not "Open with the consequence".
- **Cut the framing sentence.** Drop "This is a Routine screen. It shows…",
  "Three tiers set…" and "Surfaces differ…". The list says it.

**Words**

- **Use plurals for general behaviour.** Write "blocks releases", "when
  users connect", "if files change", "Private keys remain within the
  wallet". Use singular for one specific thing, not for a general rule
  ("A private key never leaves the wallet"). Cut "each", "every", "any",
  "one" and "own" unless they set a scope.
- **Use active verbs and name the actor.** Write "Gleam encrypts the
  vault", "Chrome provides the sender". Skip "is kept", "is refused" and
  "the platform learns".
- **Explain the feature first, then each platform.** Start with what users
  can do. Give iOS and Android details in separate sentences or bullets,
  and put file references last.
- **Say what "equivalent" means.** Write "uses the same password-based
  flow", not "works like typing the password".
- **Use ordinary verbs for access.** Write "gives the app access to the
  password", not "releases the password".
- **Join related items with "as does".** Write "Lock and reset clear the keys, as does browser startup", not "…clear the keys. So does browser startup".
- **Write "without", not "with no".** Write "addresses without keys", not "addresses with no keys".
- **Don't give objects human actions.** Signatures don't "tell", sheets
  don't "warn", nodes don't "answer".
- **Skip corporate phrasing.** Write "Changes go through pull requests",
  not "`master` accepts changes only through pull requests". Write
  "CODEOWNERS defines code ownership", not "CODEOWNERS documents
  code-owner review". Say it the way an engineer says it aloud.
- **Use direct verbs.** Write "blocks", "pins Actions", "checks
  dependencies". Skip "performs a check" and "refuses to tag".
- **Skip dramatic contrasts and emphasis.** Cut "never from", "only named
  methods", "anything else is rejected", "dedicated", "fixed", "exact",
  "disjoint", "attested". State the rule plainly.
- **Name the technical object.** Write "public key", not "which wallet".
  Use one term per thing.

**Content**

- **Cut what readers can infer.** If a word, clause or sentence can go
  without losing a fact, cut it. Spare no text, in any file.
- **Name concrete subjects.** Write "the extension and app", not "both
shells".
- **Don't manufacture contrast.** Avoid "Both do X. Only Y does Z." State
  each responsibility directly. Cut "only", "never", "always" and
  "entirely" unless the fact needs them.
- **Don't emphasize with structure.** Let the facts carry the point.
- **Say it once.** Cut a sentence that restates the one before it or
  repeats a rule from another section.
- **Cut inferable detail.** Drop explanations of obvious limits, lifecycle
  mechanics and examples that add no fact.
- **Avoid forced lists of three** and matching clauses. Let each sentence
  take its own shape.
- **Don't overstate guarantees.** Say what the code enforces.
