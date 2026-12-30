import type { Claim, Span } from "../types";
import { span } from "../extract";

type Rules = Record<string, RegExp>;
const domains = {
  "Web development":
    /\b(?:website|site|web app|landing page|webpage|store|e-?commerce)\b|वेबसाइट|वेबसाईट/i,
  "Mobile app": /\b(?:mobile app|android app|ios app|mobile application)\b/i,
  "Graphic design":
    /\b(?:logo|brochure|brand kit|poster|illustration|flyer)\b/i,
  "AI/ML": /\b(?:machine learning|chatbot|LLM|AI model)\b/i,
  Data: /\b(?:data pipeline|data analysis|data warehouse|ETL)\b/i,
  DevOps: /\b(?:CI\/CD|kubernetes|docker|devops)\b/i,
  API: /\bAPI\b/i,
  Content: /\b(?:article|copywriting|blog)\b/i,
};
const intents = {
  Fix: /\b(?:fix|repair|broken|crash|bug|fails?)\b/i,
  "Feature addition": /\b(?:add|enable|implement)\b/i,
  Integrate: /\b(?:integrate|connect)\b/i,
  Redesign: /\bredesign\b/i,
  Performance: /\b(?:slow|optimi[sz]e|performance)\b/i,
  Build: /\b(?:build|create|develop|design a|need a)\b/i,
};
const states = {
  "Partially developed":
    /\b(?:partially (?:built|developed)|half[- ]built|unfinished)\b/i,
  "Existing project":
    /\b(?:existing|already have|currently use|our current|fix|repair|redesign)\b/i,
  "New project":
    /\b(?:from scratch|new (?:website|app|project|site)|build a|create a|develop a)\b/i,
};
const scopes = {
  Component: /\b(?:button|widget|navbar|header|footer)\b/i,
  Module: /\b(?:module|dashboard|admin panel)\b/i,
  Feature: /\b(?:login|checkout|form|feature|sign[- ]?in)\b/i,
  Product: /\b(?:website|application|app|platform|store)\b/i,
};
export function matches(text: string, rules: Rules) {
  return Object.entries(rules).flatMap(([label, re]) => {
    const m = re.exec(text);
    return m ? [{ label, evidence: span(text, m.index, m[0]) }] : [];
  });
}
export function describeWork(value: string) {
  return {
    intents: matches(value, intents).map((h) => h.label),
    scope: matches(value, scopes)[0]?.label ?? "Unknown",
  };
}
// Hints for routing only. Excluded work cannot establish a project intent.
export function classify(source: string, claims: Claim[]) {
  const visible = Array.from(source);
  for (const c of claims)
    if (c.category === "Exclusion")
      for (const e of c.evidence) visible.fill(" ", e.start, e.end);
  const text = visible.join("");
  const found = matches(text, domains);
  const state = matches(text, states)[0];
  for (const c of claims) {
    if (
      c.status === "Unclear" &&
      ["Feature", "Deliverable"].includes(c.category)
    )
      for (const e of c.evidence) visible.fill(" ", e.start, e.end);
  }
  const actions = matches(visible.join(""), intents);
  const levels = matches(text, scopes);
  return {
    domains: found,
    state: state?.label ?? "State unknown",
    stateEvidence: state?.evidence as Span | undefined,
    intents: actions,
    scopes: levels,
  };
}
