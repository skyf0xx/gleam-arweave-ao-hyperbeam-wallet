---
name: technical-writing
description: Use when writing or editing prose for the Gleam repo: Markdown docs, the threat model, README files, security advisories, PR descriptions, commit bodies and review comments. Removes AI tells and over-elaboration. Triggers on "write the docs", "fix the writing", "remove AI tells", "tighten this".
---

# Technical writing

Follow `docs/WRITING.md`. It holds every rule, including the
**Technical documentation** section. Read it before writing.

## Pass order

1. Lead with the rule or condition. Cut setup such as "X isn't a problem
   unless…".
2. Name the actor and use active verbs. Cut passives and objects that act
   ("signatures tell", "the sheet warns").
3. Write "without", not "with no", and "as does", not "so does". Use plurals for general behaviour. Cut "each", "every", "any", "one" and
   "own" unless they set a scope.
4. Split long paragraphs by subject. Use bullets for comparisons and
   audit conditions. Put code references in parentheses.
5. Cut anything readers can infer. Cut text after a comma that only elaborates, restated sentences,
   inferable detail and document narration.
6. For specs and UX docs, start with what users see. Turn sequences and
   categories into lists, one item per line. Move metadata out of
   headings and semicolon chains into their own sentences. Cut slogans,
   design-speak ("one primary action"), instructions to the reader
   ("Open with…") and framing sentences ("This is a Routine screen").
7. Keep every fact. Don't change what a security statement claims.

## Check before finishing

- Would an engineer say this aloud?
- Can a clause go without losing meaning?
- Does a normal word work where a formal one sits?

Keep names that other files match on (headings, labels such as *Still a
finding if*). Search the repo for a heading before renaming it.
