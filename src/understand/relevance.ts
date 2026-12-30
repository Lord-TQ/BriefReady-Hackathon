import { topics, vocabulary, type Evidence, type Topic } from "./features";
import { describeWork } from "./classification";

const cod = /cash[-_\s]*on[-_\s]*delivery|\bcod\b/i;
function relevant(topic: Topic, text: string) {
  return (
    vocabulary[topic].test(text) || (topic === "payment" && cod.test(text))
  );
}
export function mapRequest(
  request: string,
  evidence: Evidence[],
  hints: Topic[] = [],
) {
  const wantsCod = cod.test(request);
  const requested = topics.filter(
    (t) => relevant(t, request) || hints.includes(t),
  );
  if (
    requested.includes("googleLogin") &&
    !requested.includes("authentication")
  )
    requested.push("authentication");
  const terms =
    request
      .toLowerCase()
      .match(/[a-z]{4,}/g)
      ?.filter(
        (x) =>
          !/^(?:your|with|from|into|existing|website|make|please|need|have|want|build|create|implement|improve|speed|loading|this|that|should|function|page|component|service|module|online|google)$/.test(
            x,
          ),
      )
      .slice(0, 24) ?? [];
  const mappings = [
    ...requested,
    ...(requested.length ? [] : ["lexical" as const]),
  ].map((topic) => {
    const byFile = new Map<
      string,
      {
        file: string;
        score: number;
        reason: string;
        evidence: string[];
        symbols: string[];
      }
    >();
    for (const f of evidence) {
      if (f.kind === "placeholder") continue;
      const symbol = f.value
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .split(/[^a-z]+/);
      const direct =
        topic === "lexical"
          ? terms.some((x) => symbol.includes(x))
          : vocabulary[topic].test(f.value) ||
            (topic === "payment" && wantsCod && cod.test(f.value));
      const path =
        topic !== "lexical" &&
        (vocabulary[topic].test(f.file.replace(/[/._-]/g, " ")) ||
          (topic === "payment" && wantsCod && cod.test(f.file)));
      if (!direct && !path) continue;
      const score =
        !direct || f.method === "path"
          ? 35
          : f.kind === "stack"
            ? 45
            : f.kind === "api"
              ? 75
              : f.kind === "call" || f.kind === "authentication-reference"
                ? 90
                : 65;
      const row = byFile.get(f.file) ?? {
        file: f.file,
        score: 0,
        reason: "",
        evidence: [],
        symbols: [],
      };
      if (score > row.score) {
        row.score = score;
        row.reason =
          score === 35
            ? "Path matches " + topic
            : "Matching " + f.kind + " for " + topic;
        row.evidence.unshift(f.id);
      } else if (direct && row.evidence.length < 10) row.evidence.push(f.id);
      if (direct && f.method !== "path" && row.symbols.length < 8)
        row.symbols.push(f.value);
      byFile.set(f.file, row);
    }
    return {
      topic,
      matches: [...byFile.values()]
        .sort((a, b) => b.score - a.score || a.file.localeCompare(b.file))
        .slice(0, 12),
    };
  });
  return {
    request,
    ...describeWork(request),
    mappings,
    candidates: [
      ...new Map(
        mappings
          .flatMap((m) => m.matches)
          .sort((a, b) => a.score - b.score)
          .map((x) => [x.file, x]),
      ).values(),
    ].sort((a, b) => b.score - a.score),
  };
}

import { mixedClaims } from "./languages";
import { span } from "../extract";
import type { Claim } from "../types";
// Hints are retrieval terms only, including mentions in excluded scope.
export function mapMultilingual(
  request: string,
  evidence: Evidence[],
  claims: Claim[] = [],
) {
  const original = Array.from(request);
  const anchored = [
    ...(mixedClaims(request, 0, request, span) ?? []),
    ...claims,
  ].filter(
    (c) =>
      c.status !== "Missing" &&
      c.evidence.some(
        (e) =>
          e.quote &&
          e.start >= 0 &&
          original.slice(e.start, e.end).join("") === e.quote,
      ),
  );
  const hints = topics.filter((t) =>
    anchored.some((c) => vocabulary[t].test(c.value)),
  );
  if (/लॉग\s?इन|लॉगिन|प्रवेश|साइन इन/.test(request)) hints.push("authentication");
  if (/(?:गूगल|गुगल|google)\s*(?:लॉगिन|login)/i.test(request))
    hints.push("googleLogin");
  if (/पेमेंट|भुगतान|देयक|चेकआउट/.test(request)) hints.push("payment");
  if (/डॅशबोर्ड|डैशबोर्ड/.test(request)) hints.push("dashboard");
  if (/खोज|शोध/.test(request)) hints.push("search");
  return mapRequest(request, evidence, hints);
}
