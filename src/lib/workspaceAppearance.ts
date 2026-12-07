export type WorkspaceView =
  | "overview"
  | "garage"
  | "chargers"
  | "compare"
  | "journeys"
  | "readiness"
  | "settings";

export function workspaceView(pathname: string): WorkspaceView {
  const section = pathname.split("/")[2];
  switch (section) {
    case "garage":
    case "chargers":
    case "compare":
    case "journeys":
    case "settings":
      return section;
    case "journeyproof":
      return "readiness";
    default:
      return "overview";
  }
}
