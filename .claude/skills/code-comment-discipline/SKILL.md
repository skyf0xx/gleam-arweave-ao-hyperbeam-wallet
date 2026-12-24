---
name: code-comment-discipline
description: Apply whenever writing or editing source code in any core's build agent (backend-eng, ui-builder, or equivalent). Governs whether a comment belongs, what it may say, and how it is worded. Default is no comment; a comment covers the non-obvious, in plain, grade-6 English, with no trailing "so"/"which means" clause. States the current behavior and its reason; the code, the task, and the conversation behind the change stay out.
---

# Code Comment Discipline

Identifiers and structure explain what code does. A comment covers what
they leave out. Before writing one, try renaming a variable or function.

## When a comment belongs

- An outside constraint the call site hides: an undocumented API
  limit, a browser quirk, a platform requirement.
- An invariant that types and names leave implicit ("callers hold the lock").
- A workaround for a specific dependency bug, with enough detail to show
  when it can go.
- Behavior that looks like a mistake and is intentional.

## Structure

1. **Purpose.** One present-tense sentence with the code as subject:
   "Validates the transaction before signing."
2. **Mechanism, in execution order.** Each condition (version, branch,
   mode) gets its own sentence. Name the flag, API, or check in
   backticks, then its effect.
3. **Rationale next to its mechanism**, as its own sentence, not a
   trailing clause on the mechanism's sentence.
4. **Lifetime or scope**, when it matters: when the behavior starts and
   ends.

## Length

A comment is as short as it can be while keeping the constraint. One line
fits most. A second sentence covers each extra condition, and a comment
passes three to four lines only for several distinct conditions. Every
sentence carries a fact the reader needs; drop a detail the reader doesn't.

## Sentence shapes

Write each sentence in one of the shapes in `docs/WRITING.md` § Code
changes, and follow its limits on length, punctuation and words.

- Skip "Object + now + effect". "Now" records history.
- Keep a comment the commit message also covers. Code readers need it.

## Wording

- Plain, grade-6 English. Common words over technical or formal ones.
  Spell out an abbreviation or an internal name the reader won't
  recognize; name a variable or constant only when the reader needs that
  exact name to act on the comment.
- Use precise verbs: validates, rejects, persists, restores, resolves,
  dispatches, filters, verifies, expires, releases. "Handles" and "deals
  with" become the specific operation.
- Write in the present tense throughout.
- One short sentence per fact. No nested clauses, no comma chains, no
  colon-heavy constructions.
- Never append a reason or result to a statement with "so", "which
  means", "allowing", "making", or "ensuring". State the one fact that
  matters as its own sentence, not the pair.
  Wrong: "Retries once, so a dropped connection doesn't fail the request."
  Right: "Retries once on a dropped connection."
- Use positive language: name the behavior that happens. "Android rejects
  the gesture" replaces "the tap does nothing"; "returns early" replaces
  "does nothing"; "the balance is hidden" replaces "shows no balance". A
  negative stays when it states a constraint or security guarantee ("the
  token never reaches the log").
- Open with the behavior. Drop "This allows", "This makes sure", "It is
  worth noting", "In order to", and closing summaries such as "This
  ensures robust security". `pr-writing` lists further filler.
- Describe what the code does, not how useful or important it is.
- Don't restate the same fact twice, in the comment or against the code
  below it.

Examples:

```java
// `flush` will read stale entries if callers skip `lock`.
```

```java
/** Waits briefly for fresh results after the cache expires. */
```

```java
/**
 * Drops touches under other apps' windows to stop overlay spoofing.
 * Reports `touchBlocked` for each dropped touch.
 * Checks `FLAG_WINDOW_IS_PARTIALLY_OBSCURED` to cover Android 10 and 11.
 * Guards the sheet only when open.
 */
```

## Before writing a comment, check

Does it say something the code doesn't already show? Can it be shorter?
Does it read naturally out loud? Does it tack a reason onto a statement
instead of giving one fact? Is every technical term and name in it
actually needed? Is it accurate?

## Excluded from every comment

- The task, ticket, request, or conversation behind the change.
- History: "used to be", "changed from", "removed", "previously", "now we".
  A comment states the current state and its reason.
- Prose that repeats an identifier ("increments the counter" above
  `counter++`).
- Invented behavior or detail the code doesn't have.

## Existing comments

Rewrite or delete a comment that breaks these rules when editing nearby.
