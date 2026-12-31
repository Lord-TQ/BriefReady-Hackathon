import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "./ui";
import "./navigation-tour.css";

type TourStep = {
  target: string;
  title: string;
  description: string;
  page?: string;
  sidebar?: boolean;
  requiresAnalysis?: boolean;
};

const detailedSteps: TourStep[] = [
  {
    target: "create",
    sidebar: true,
    title: "Start a project",
    description:
      "Create a project here, or explore the Juniper Studio demo from the dashboard.",
  },
  {
    target: "request-input",
    page: "Requirements",
    title: "Enter a client request",
    description:
      "Paste a message or describe the work here. You can also choose an example beside the request.",
  },
  {
    target: "attachments",
    page: "Requirements",
    title: "Add supporting files",
    description:
      "Use Attach to add documents or other supported media. Available file types depend on the service configuration.",
  },
  {
    target: "analyse-button",
    page: "Requirements",
    title: "Analyse the request",
    description:
      "Select Analyse request after entering text. Gemini review is optional; enabling it sends the request to Google.",
  },
  {
    target: "register",
    page: "Analysis",
    requiresAnalysis: true,
    title: "Explore the analysis",
    description:
      "Use these sections to inspect all findings, source trace, conflicts, exclusions and work items.",
  },
  {
    target: "findings",
    page: "Analysis",
    requiresAnalysis: true,
    title: "Check each finding",
    description:
      "Filter confirmed, unclear and missing items. Select a finding to inspect it alongside the client’s words.",
  },
  {
    target: "decisions-page",
    page: "Decisions",
    requiresAnalysis: true,
    title: "Resolve open decisions",
    description:
      "Answer or skip questions, review why they matter and see what comes next. Answers update the draft.",
  },
  {
    target: "brief-tabs",
    page: "Brief",
    requiresAnalysis: true,
    title: "Review the brief",
    description:
      "Switch between Brief, Checklist and Questions. Review and edit the brief before sharing it.",
  },
  {
    target: "export-tools",
    page: "Brief",
    requiresAnalysis: true,
    title: "Export your work",
    description:
      "Use Markdown to download the brief, Print for a printable copy, or More exports for other documents.",
  },
  {
    target: "Replay",
    sidebar: true,
    title: "Compare changes",
    description:
      "Change requests opens Scope Replay, where you can compare a client’s follow-up with the earlier request.",
  },
  {
    target: "MID",
    sidebar: true,
    title: "Build and support",
    description:
      "Development brings together delivery updates. Maintenance, just below it, is for support after delivery.",
  },
];

// Without an analysis, show the actual navigation stages rather than
// repeatedly spotlighting the same empty-state message.
const previewSteps: TourStep[] = [
  {
    target: "step-Analysis",
    page: "Analysis",
    title: "Explore the analysis",
    description:
      "After you analyse a request, this stage shows findings, source evidence, conflicts and work items.",
  },
  {
    target: "step-Decisions",
    page: "Decisions",
    title: "Resolve open decisions",
    description:
      "This stage presents the questions you can answer or skip after analysis. Answers update the draft.",
  },
  {
    target: "step-Brief",
    page: "Brief",
    title: "Review and export the brief",
    description:
      "The brief stage contains the editable brief, checklist and questions, plus Markdown and print options.",
  },
];

type Bounds = { top: number; left: number; width: number; height: number };

export function NavigationTour({
  prepare,
  close,
  hasAnalysis,
}: {
  prepare: (destination: string | undefined, sidebar: boolean) => void;
  close: (finished?: boolean) => void;
  hasAnalysis: boolean;
}) {
  const [steps] = useState(() =>
    hasAnalysis
      ? detailedSteps
      : [
          ...detailedSteps.slice(0, 4),
          ...previewSteps,
          ...detailedSteps.slice(9),
        ],
  );
  const [step, setStep] = useState(0);
  const [bounds, setBounds] = useState<Bounds>();
  const [missing, setMissing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);

  useEffect(() => {
    const current = steps[step];
    prepare(current.page, !!current.sidebar);
    setBounds(undefined);
    setMissing(false);
    const measure = () => {
      const selector = current.sidebar ? "data-tour" : "data-tour-detail";
      const matches = Array.from(
        document.querySelectorAll<HTMLElement>(
          `[${selector}="${current.target}"]`,
        ),
      );
      let target = matches.find(
        (element) =>
          !element.closest("[hidden]") && element.getClientRects().length > 0,
      );
      if (!target && current.requiresAnalysis) {
        target = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-tour-detail="needs-analysis"]',
          ),
        ).find(
          (element) =>
            !element.closest("[hidden]") && element.getClientRects().length > 0,
        );
        setMissing(true);
      } else setMissing(false);
      if (!target) return setBounds(undefined);
      const r = target.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= 0 || r.left >= window.innerWidth)
        return setBounds(undefined);
      setBounds({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    const timer = window.setTimeout(() => {
      const selector = current.sidebar ? "data-tour" : "data-tour-detail";
      const target = Array.from(
        document.querySelectorAll<HTMLElement>(
          `[${selector}="${current.target}"]`,
        ),
      ).find(
        (element) =>
          !element.closest("[hidden]") && element.getClientRects().length > 0,
      );
      target?.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "instant",
      });
      measure();
    }, 350);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  const focusControls = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
    if (event.key !== "Tab") return;
    const buttons = Array.from(
      panel.current?.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ) ?? [],
    );
    if (!buttons.length) return;
    const first = buttons[0],
      last = buttons[buttons.length - 1];
    if (
      event.shiftKey &&
      (document.activeElement === first ||
        document.activeElement === panel.current)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="navigation-tour" onKeyDown={focusControls}>
      <div className={"navigation-tour-blocker" + (bounds ? "" : " dimmed")} />
      {bounds && (
        <div
          className="navigation-tour-spotlight"
          style={{
            left: bounds.left - 5,
            top: bounds.top - 5,
            width: bounds.width + 10,
            height: bounds.height + 10,
          }}
        />
      )}
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="navigation-tour-title"
        aria-describedby="navigation-tour-description"
        className="navigation-tour-panel"
        style={
          bounds
            ? ({
                "--tour-top": `${Math.max(16, Math.min(bounds.top, window.innerHeight - 300))}px`,
                "--tour-left": `${bounds.left + bounds.width + 370 < window.innerWidth ? bounds.left + bounds.width + 24 : Math.max(16, bounds.left - 365)}px`,
              } as React.CSSProperties)
            : undefined
        }
      >
        <div className="navigation-tour-heading">
          <span>
            Navigation tour · {step + 1} of {steps.length}
          </span>
          <Button
            className="ghost icon"
            aria-label="Close tour"
            onClick={() => close()}
          >
            <X />
          </Button>
        </div>
        <div aria-live="polite">
          <h2 id="navigation-tour-title">{steps[step].title}</h2>
          <p id="navigation-tour-description">{steps[step].description}</p>
          {missing && (
            <p className="navigation-tour-note">
              This section appears after you analyse a request. You can revisit
              the tour then to see its controls.
            </p>
          )}
        </div>
        <div className="navigation-tour-actions">
          <Button className="ghost" onClick={() => close()}>
            Skip tour
          </Button>
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Back</Button>}
          <Button
            className="primary"
            onClick={() =>
              step === steps.length - 1 ? close(true) : setStep(step + 1)
            }
          >
            {step === steps.length - 1 ? "Done" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}
