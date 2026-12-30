import { vocabulary, type Evidence } from "./features";
import type { mapRequest } from "./relevance";
import type { Claim } from "../types";
import { span } from "../extract";
import type { CodebaseContext } from "./codeContract";
const actions = [
  [
    "Preserve",
    /\b(?:keep|preserve|retain|unchanged|same rehne do|mat badal\w*|(?:change|modify|remove|delete|hata\w*) mat|(?:do not|don't|never) (?:change|modify|remove|delete))\b|बदलू नका|कायम ठेवा|मत बदल|बदलना मत|जैसा है रहने दो/i,
  ],
  [
    "Remove",
    /\b(?:remove|delete|disable|hata(?:o|na|ye| do)?|nikaal)\b|हटा|काढ|निकाल/i,
  ],
  [
    "Modify",
    /\b(?:change|update|redesign|fix|improve|modify|optimi[sz]e|badal\w*|sudhar\w*|replace)\b|सुधार|बदल|ठीक|दुरुस्त/i,
  ],
  [
    "Add",
    /\b(?:add|enable|introduce|jod\w*|include)\b|जोड|जोड़|जोड़ें|शामिल|वाढव/i,
  ],
] as const;
const cod = /cash[-_\s]*on[-_\s]*delivery|\bcod\b|सीओडी/i;
const google =
  /google[-_\s]*(?:login|sign[- ]?in|oauth|auth)|signInWithGoogle|(?:गूगल|गुगल|google)\s*लॉगिन/i;
const checkout = /checkout|चेकआउट/i;
const labels = {
  Add: "Addition",
  Modify: "Modification",
  Remove: "Removal",
  Preserve: "Preservation",
};
export function changePlan(
  request: string,
  mapping: ReturnType<typeof mapRequest>,
  observed: Evidence[],
  limited: boolean,
  snapshot: string,
  claims: Claim[] = [],
) {
  const changes: NonNullable<CodebaseContext["changes"]> = [];
  const notes = new Set<string>();
  const chars = Array.from(request);
  const facts = new Map(observed.map((f) => [f.id, f]));
  let offset = 0;
  const split =
    /[,;.!?\n।]|\b(?:aur|lekin|but|magar)\b|\s+(?:और|आणि|पण|लेकिन|मगर)\s+|\band\s+(?=add|fix|remove|keep|replace|disable|improve|enable|preserve|modify|optimize)/i;
  for (const raw of request.split(split, 100)) {
    const part = raw.trim(),
      start = request.indexOf(raw, offset) + raw.indexOf(part);
    offset = start + part.length;
    if (
      !part ||
      changes.length >= 32 ||
      /\b(?:maybe|if|unless|might|instead|except|without|shayad|agar)\b|अगर|शायद|कदाचित|जर\s/i.test(
        part,
      ) ||
      request[start + part.length] === "?"
    )
      continue;
    const action = actions.find(([, re]) => re.test(part))?.[0];
    if (
      !action ||
      /\b(?:do not keep|don.t keep|do not preserve|never keep)\b/i.test(part) ||
      (action !== "Preserve" &&
        /\b(?:not|never|don['’]t|mat|nahi|no)\b|नको|नहीं|नका/i.test(part))
    )
      continue;
    const normalized = part
      .replace(/लॉगिन/g, "login")
      .replace(/पेमेंट|भुगतान|देयक/g, "payment")
      .replace(/डॅशबोर्ड|डैशबोर्ड/g, "dashboard")
      .replace(/खोज|शोध/g, "search");
    const topics: [string, RegExp][] = [];
    if (cod.test(part)) topics.push(["Cash on delivery", cod]);
    if (google.test(part)) topics.push(["Google login", google]);
    if (checkout.test(part)) topics.push(["Checkout", checkout]);
    if (/backend|बैकएंड|बॅकएंड/i.test(part))
      topics.push(["Backend", /backend|^server\b/i]);
    for (const [k, re] of Object.entries(vocabulary)) {
      if (
        !re.test(normalized) ||
        k === "googleLogin" ||
        (k === "authentication" && google.test(part)) ||
        (k === "payment" && (checkout.test(part) || cod.test(part)))
      )
        continue;
      topics.push([k, re]);
    }
    for (const [feature, re] of topics) {
      if (changes.length >= 32) break;
      const source = span(request, start, part);
      const ids = claims
        .filter(
          (c) =>
            c.status !== "Missing" &&
            c.evidence.some(
              (e) =>
                e.start < source.end &&
                e.end > source.start &&
                chars.slice(e.start, e.end).join("") === e.quote &&
                (re.test(c.value) ||
                  (re.test(e.quote) &&
                    e.start >= source.start &&
                    e.end <= source.end &&
                    !/[,.]|\band\b|\baur\b/i.test(e.quote))),
            ),
        )
        .map((c) => c.id);
      const refs = observed
        .filter(
          (f) =>
            f.kind !== "placeholder" &&
            (re.test(f.value) ||
              (action === "Preserve" &&
                feature === "Backend" &&
                f.kind === "api")),
        )
        .sort(
          (a, b) => Number(a.method === "path") - Number(b.method === "path"),
        )
        .slice(0, 16);
      const direct = refs.find(
        (f) =>
          f.method !== "path" &&
          f.kind !== "module" &&
          f.kind !== "stack" &&
          f.method !== "configuration" &&
          f.method !== "manifest" &&
          f.method !== "lock",
      );
      const intent = labels[action];
      const location = direct
        ? direct.file + " line " + direct.line + " (" + direct.id + ")"
        : "";
      const reason = direct
        ? action === "Add"
          ? "Existing source match · " +
            location +
            ". Review for reuse before adding functionality."
          : intent +
            " candidate · " +
            location +
            ". Verify behavior before changing it."
        : refs.length
          ? "Path or dependency only. Check implementation before " +
            intent.toLowerCase() +
            "."
          : action === "Add" && !limited
            ? "Addition candidate. No direct evidence found in inspected files."
            : "Insufficient evidence for " +
              intent.toLowerCase() +
              ". Review manually.";
      const evidence = refs.map((f) => f.id);
      changes.push({
        action,
        feature,
        source,
        requirementIds: [...new Set(ids)].slice(0, 16),
        files: [...new Set(evidence.map((id) => facts.get(id)!.file))],
        evidence,
        grade: direct
          ? "source-match"
          : refs.length
            ? "indirect"
            : limited
              ? "unknown"
              : "no-match",
        reason,
        reviewRequired: true,
        snapshot,
      });
      notes.add(feature + " · " + reason);
      if (
        re === google &&
        action === "Add" &&
        mapping.mappings.some(
          (m) => m.topic === "authentication" && m.matches.length,
        )
      )
        notes.add(
          "Review existing authentication matches and preserve unrelated sign-in methods.",
        );
    }
  }
  return { changes, hints: [...notes].slice(0, 20) };
}
