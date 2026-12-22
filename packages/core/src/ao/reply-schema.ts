import { z } from "zod";
import { tagSchema } from "../arweave/graphql-schema";

const unknownField = z.unknown().optional();

const tagListSchema = z
  .array(tagSchema.nullable().catch(null))
  .catch([])
  .transform((tags) => tags.filter((tag) => tag !== null));

const messageSchema = z
  .object({ Data: unknownField, data: unknownField, Tags: unknownField, tags: unknownField })
  .transform((message) => ({
    data: message.Data ?? message.data,
    tags: tagListSchema.parse(message.Tags ?? message.tags),
  }));

const messageListSchema = z
  .array(messageSchema.nullable().catch(null))
  .catch([])
  .transform((messages) => messages.filter((message) => message !== null));

/**
 * A compute result or dry-run reply, in either letter case the node
 * used. Reads the top-level error and the outgoing messages. Anything
 * that isn't an object has neither, and a message that isn't an object
 * is skipped.
 */
export const aoReplySchema = z
  .object({ Error: unknownField, error: unknownField, Messages: unknownField, messages: unknownField })
  .transform((body) => ({
    error: body.Error ?? body.error,
    messages: messageListSchema.parse(body.Messages ?? body.messages),
  }))
  .catch({ error: undefined, messages: [] });
