# Writing

These rules cover pull requests, commit messages, security advisories
and comments. Readers are smart but may not know the code. Use the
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

| Hard to read | Plain |
| --- | --- |
| The check reports agreed when no gateway confirmed any value. | Gateways omit the decimals. The check still reports "agreed". |
| A severity set above the draft's answers loses the attestation's points. | A report rated higher than it should be loses its scan points. |
