import type { understand } from "./understand/workItems";
import type { ExtractionDiagnostic } from "./understand/diagnostics";
import type { InputQualityIssue } from "./understand/inputQuality";
import type { MeetingEvent } from "./understand/meeting";
import type {
  DeferredQuestion,
  SuppressedQuestion,
} from "./generate/questions";
import type { DependencyGraph } from "./generate/dependencies";
import type { VerificationSummary } from "./verify/qualityGate";
import type { TaskReadiness } from "./generate/readiness";
export const categories = [
  "Deliverable",
  "Feature",
  "Budget",
  "Timeline",
  "Responsibility",
  "Constraint",
  "Acceptance",
  "Design",
  "Performance",
  "Context",
  "Exclusion",
  "Scope",
] as const;
export type Category = (typeof categories)[number];
export type Status = "Confirmed" | "Unclear" | "Missing";
export type Span = { quote: string; start: number; end: number };
export type Claim = {
  id: string;
  category: Category;
  value: string;
  status: Status;
  evidence: Span[];
  reason: string;
  // Shared by every side of one open conflict, such as "budget" or
  // "scope:checkout". Unlike the reason, it does not depend on wording.
  conflict?: string;
  // The decision from src/ontology.ts that a missing detail, or the answer to
  // it, stands for.
  decision?: string;
  // Set when a finding that looked confirmed did not pass verification. Its
  // status is then Unclear, so nothing can present it as agreed.
  withheld?: Exclude<import("./verify/qualityGate").GateStatus, "passed">;
  question?: string;
  localizedQuestion?: string;
  affects?: string[];
  priority?: number;
  basePriority?: number;
  priorityReason?: string;
};
export type Candidate = {
  category: Category;
  value: string;
  quote: string;
  status: "Confirmed" | "Unclear";
  reason: string;
  question: string;
};
export type Result = {
  understandingChecks?: import("./generate/understanding").UnderstandingCheck[];
  recommendations?: import("./generate/recommendations").Recommendation[];
  assumptions?: import("./generate/recommendations").Assumption[];
  codebaseContext?: import("./understand/codeContract").CodebaseContext;
  language?: string;
  extractionDiagnostics?: ExtractionDiagnostic[];
  inputQuality?: InputQualityIssue[];
  sourceRevision?: number;
  processing?: { completed: number; total: number };
  meetingEvents?: MeetingEvent[];
  // The request, followed by any client answers.
  source: string;
  // The untouched request, set once answers have been added.
  request?: string;
  labels: string[];
  classification?: ReturnType<typeof understand>["classification"];
  workItems?: ReturnType<typeof understand>["workItems"];
  constraintIds?: string[];
  claims: Claim[];
  questions: Claim[];
  suppressedQuestions?: SuppressedQuestion[];
  deferredQuestions?: DeferredQuestion[];
  dependencies?: Omit<DependencyGraph, "boosts">;
  verification?: VerificationSummary;
  readiness?: TaskReadiness[];
  warnings: string[];
  mode: string;
};
export const sample =
  "Build a modern website for my clothing brand with a contact form. I will supply the photos. My budget is ₹25,000. Need it ASAP.";
export const examples = [
  ["Brand website", sample],
  [
    "Login issue",
    "On Safari, clicking Sign In returns me to login instead of my dashboard. Please fix it.",
  ],
  [
    "Mixed tasks",
    "I already have a React website. Add Google login and fix the slow loading dashboard. No checkout. Budget capped at $2,000.",
  ],
  [
    "Design brief",
    "Design one square logo. Deliver SVG and PNG by 18 June 2027. Budget ₹8,000. I supply the sketch. Match the attached colours.",
  ],
];
