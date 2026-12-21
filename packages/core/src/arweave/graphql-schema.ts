import { z } from "zod";

export const tagSchema = z.object({ name: z.string(), value: z.string() });

export const nullable = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? null);

export const blockSchema = <T extends z.ZodRawShape>(shape: T) => nullable(z.object(shape));

export const transactionsConnection = <N extends z.ZodType>(node: N) =>
  z.object({
    edges: z
      .array(z.object({ cursor: z.string().optional(), node }))
      .nullish()
      .transform((edges) => edges ?? []),
    pageInfo: z.object({ hasNextPage: z.boolean().optional() }).nullish(),
  });

export const transactionsReply = <N extends z.ZodType>(node: N) =>
  z.object({ data: z.object({ transactions: transactionsConnection(node).nullish() }).nullish() });

export const graphqlErrorsSchema = z.object({
  errors: z
    .array(z.object({ message: z.string() }))
    .optional()
    .catch(undefined),
});
