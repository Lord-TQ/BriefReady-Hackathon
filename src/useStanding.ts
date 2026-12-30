import { useEffect, useState } from "react";
import type { Standing } from "./verify/eligibility";
import type { TaskReadiness } from "./generate/readiness";
import type { DependencyGraph } from "./generate/dependencies";
import { api, explain, type Saved } from "./projectApi";
type Report = {
  version: number;
  sourceRevision: number;
  tasks: TaskReadiness[];
  requirements: (Standing & {
    id: string;
    value: string;
    category: string;
    reason: string;
  })[];
  dependencies: Omit<DependencyGraph, "boosts">;
  approvedScope: number | null;
};
export function useStanding(saved: Saved | undefined, page: string) {
  const [data, set] = useState<Report>(),
    [error, fail] = useState(""),
    [tick, bump] = useState(0);
  const id = saved?.id,
    version = saved?.version;
  useEffect(() => {
    let active = true;
    set(undefined);
    fail("");
    if (!id || !saved?.state?.result || page === "Inactive") return;
    api("/" + id + "/readiness")
      .then((r) => {
        if (active) {
          if (r.version !== version)
            throw Error(
              "Newer save detected. Reopen the saved version from Manage.",
            );
          if (
            !Array.isArray(r.tasks) ||
            !Array.isArray(r.requirements) ||
            !Array.isArray(r.dependencies?.edges)
          )
            throw Error("Incomplete readiness report.");
          set(r);
        }
      })
      .catch((e) => {
        if (active) fail(explain(e));
      });
    return () => {
      active = false;
    };
  }, [id, version, page, tick]);
  return {
    data: data?.version === version ? data : undefined,
    error:
      error ||
      (!saved?.state?.result
        ? "Save a current analysis to see approval and dependency checks."
        : ""),
    refresh: () => bump((t) => t + 1),
  };
}
