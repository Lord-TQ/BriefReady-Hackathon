import type { Category, Span } from "../types";

export type ExtractionIssueCode =
  | "missing-quotation"
  | "ambiguous-quotation"
  | "instruction-like-content"
  | "unsupported-requirement"
  | "missing-uncertainty-reason"
  | "unclear-source-text"
  | "unestablished-speaker-approval"
  | "vague-confirmation"
  | "lost-condition-or-uncertainty"
  | "lost-negation"
  | "incorrect-number"
  | "incorrect-currency"
  | "unlinked-repair"
  | "review-rejection"
  | "review-omission"
  | "unsupported-translation"
  | "invalid-structured-output";

export type ExtractionIssue = { code: ExtractionIssueCode; message: string };

export type ExtractionDiagnostic = {
  segment?: number;
  stage: "extraction" | "repair" | "review" | "translation";
  candidate?: {
    index: number;
    category: Category;
    value: string;
    quote: string;
  };
  issue: ExtractionIssue;
  // Exact code-point spans in Result.source. Multiple matches are not a selected location.
  sourceLocations: Span[];
  correction: "not-attempted" | "succeeded" | "failed";
  withheld: boolean;
  needsHumanInterpretation: boolean;
};

export class ExtractionOutputError extends Error {
  constructor(readonly diagnostics: ExtractionDiagnostic[]) {
    super("Gemini returned invalid structured output.");
    this.name = "ExtractionOutputError";
  }
}
