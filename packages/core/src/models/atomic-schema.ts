import { z } from "zod";
import { atomicString } from "./balance";

export const atomicStringSchema = (pattern?: RegExp) =>
  z
    .unknown()
    .optional()
    .transform((value) => atomicString(value, pattern));
