/**
 * Each shell's transport builds this from its platform's own view of the
 * sender (in the extension, Chrome's `runtime.MessageSender`), never from
 * the message body. A page can't claim another origin or a higher tier.
 */
export type CallerContext =
  | { tier: "extension" }
  | { tier: "contentScript"; origin: string; tabId: number | undefined }
  | { tier: "site"; origin: string };

export type CallerTier = CallerContext["tier"];
