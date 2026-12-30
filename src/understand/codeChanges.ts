import { codebaseSchema, type CodebaseContext } from "./codeContract";
// Compare inventories only. Absence in an incomplete scan is not evidence of removal.
export function compareSnapshots(
  previous: CodebaseContext,
  current: CodebaseContext,
) {
  const a = codebaseSchema.parse(previous),
    b = codebaseSchema.parse(current);
  if (a.repository.id !== b.repository.id || a.repository.id === "upload")
    throw Error("Supply the same explicit repository id for both scans");
  const files = (c: CodebaseContext) =>
    new Map(c.inventory.map((f) => [f.file, f.hash]));
  const before = files(a),
    after = files(b);
  function elements(c: CodebaseContext) {
    const refs = new Set([
      ...c.api,
      ...c.architecture,
      ...c.database,
      ...c.technology,
      ...c.constraints,
      ...c.observed.filter((f) => f.kind === "call").map((f) => f.id),
    ]);
    return new Map(
      c.observed
        .filter((f) => refs.has(f.id))
        .map((f) => [JSON.stringify([f.file, f.kind, f.method, f.value]), f]),
    );
  }
  const old = elements(a),
    next = elements(b);
  const provisional =
    a.bounded ||
    b.bounded ||
    !a.inspectedFiles ||
    !b.inspectedFiles ||
    JSON.stringify(a.coverage.limits) !== JSON.stringify(b.coverage.limits);
  return {
    from: a.repository.snapshot,
    to: b.repository.snapshot,
    provisional,
    changedEvidenceGrades: b.features.flatMap((f) => {
      const old = a.features.find((x) => x.topic === f.topic);
      return old && old.status !== f.status
        ? [
            {
              topic: f.topic,
              before: old.status,
              after: f.status,
              previousEvidence: old.evidence,
              currentEvidence: f.evidence,
            },
          ]
        : [];
    }),
    affectedCandidates: [
      ...new Set([...a.candidates, ...b.candidates].map((x) => x.file)),
    ].filter((file) => before.get(file) !== after.get(file)),
    onlyBefore: [...before.keys()].filter((k) => !after.has(k)),
    onlyAfter: [...after.keys()].filter((k) => !before.has(k)),
    modified: [...before.keys()].filter(
      (k) => after.has(k) && before.get(k) !== after.get(k),
    ),
    observedBeforeOnly: [...old]
      .filter(([key]) => !next.has(key))
      .map(([, f]) => f),
    observedAfterOnly: [...next]
      .filter(([key]) => !old.has(key))
      .map(([, f]) => f),
  };
}
