import { useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { workspaceDrafts as drafts } from "./workspaceDraftCache";
// Per-tab memory only: preserves unsaved work while navigating without persisting private
// routes to localStorage, a service worker, analytics or another user's account.
export function useDraftState<T>(feature: string, field: string, initial: T) {
  const { session } = useAuth();
  const key = `${session?.user.id ?? "signed-out"}:${feature}:${field}`;
  const [value, setValue] = useState<T>(() => {
    const item = drafts.get(key);
    return item && Date.now() - item.at < 2 * 3600000
      ? (item.value as T)
      : initial;
  });
  const current = useRef(value);
  const update: React.Dispatch<React.SetStateAction<T>> = (next) => {
    const resolved =
      typeof next === "function"
        ? (next as (value: T) => T)(current.current)
        : next;
    current.current = resolved;
    // Cache the input immediately: navigating away can discard a queued render.
    if (drafts.size >= 200 && !drafts.has(key))
      drafts.delete(drafts.keys().next().value!);
    drafts.set(key, { at: Date.now(), value: resolved });
    setValue(() => resolved);
  };
  return [value, update] as const;
}
