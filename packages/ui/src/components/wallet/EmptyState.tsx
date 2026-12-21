import { EmptyState as EmptyStatePrimitive } from "../../primitives/empty-state";

/** Wraps `primitives/empty-state`. Its callers here pass only `message`. */
export interface EmptyStateProps {
  message: string;
}

export function EmptyState({ message }: EmptyStateProps) {
  return <EmptyStatePrimitive message={message} />;
}
