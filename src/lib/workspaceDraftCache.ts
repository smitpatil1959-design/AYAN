export const workspaceDrafts = new Map<
  string,
  { at: number; value: unknown }
>();
export function clearWorkspaceDrafts() {
  workspaceDrafts.clear();
}
