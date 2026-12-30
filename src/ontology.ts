import type { Category, Claim } from "./types";
import { quoted } from "./facts";

// The decisions each kind of job needs before anyone can estimate it. A new
// kind of job is a new block in the table below, not a new branch in analyse().
export type Context = {
  // The request, plus confirmed English values for multilingual requests.
  text: string;
  claims: Claim[];
};
type Facts = Context & {
  web: boolean;
  bug: boolean;
  slow: boolean;
  // Building or reshaping a whole site, rather than changing part of one.
  site: boolean;
  // Confirmed work of this kind, ignoring repairs. Tentative and excluded work
  // cannot raise a question that assumes it.
  doing: (kind: RegExp, except?: RegExp) => boolean;
  says: (pattern: RegExp) => boolean;
};
// An app store is where an app is published, not a shop website.
export const website =
  /\b(?:site|website|web app|landing page|webpage|(?<!\b(?:app|play|google) )store|e-?commerce)\b/i;
type Decision = {
  id: string;
  category: Exclude<Category, "Feature">;
  value: string;
  reason: string;
  question: string;
  // More affected areas raise the question's priority.
  affects: string[];
  // Words that show the client already covered it.
  known?: RegExp;
  // The work can start before this is settled. Every other decision changes
  // what has to be built, so it holds the work up.
  canWait?: true;
  // Decisions to settle first, because their answer can make this one pointless.
  after?: string[];
};
type Job = {
  when: (f: Facts) => boolean;
  // The work these decisions are about. Left out when "when" reads the work.
  work?: RegExp;
  decisions: Decision[];
};

const repair = /\b(?:bug|fix|repair|crash|error|fails?|broken|not working)\b/i;
// "Show products on the website" is one part of it, not the site itself.
const wholeSite = new RegExp(
  "(?<!\\b(?:on|in|to|into) (?:the|my|our|your|this) )" + website.source,
  "i",
);
const speed =
  /\b(?:slow(?:ly)?|speed|fast(?:er)?|performance|optimi[sz]\w*|takes too long|load(?:s|ing)?)\b/i;
const sales = /checkout|online store|e-?commerce|(?:buy|sell|shop) online/i;

const reporting = ({ doing, slow }: Facts) =>
  !slow &&
  doing(
    /\b(?:build|create|develop|design|add|make|need|want|new)\b.*\b(?:dashboards?|reports?|reporting)\b|^\s*(?:\S+\s+){0,3}(?:dashboards?|reports?|reporting)\s*$/i,
  );
// "Move the blog to phase 2" is planning, not a migration.
const moving = (what: string) => {
  const kind = new RegExp(
    `\\b(?:migrat\\w+|move|transfer|switch|port)\\b.*\\b(?:${what})\\b.*\\b(?:to|from|into)\\b|\\b(?:${what})\\b.*\\bmigration\\b`,
    "i",
  );
  return ({ doing }: Facts) =>
    doing(
      kind,
      /\b(?:to|into) (?:the )?(?:phase|version|release|v\d|next|later|second|end|top|bottom|left|right)\b/i,
    );
};
const pages = "site|website|store|shop|blog|wordpress|wix|squarespace|shopify";

const jobs: Job[] = [
  {
    when: ({ bug }) => bug,
    work: repair,
    decisions: [
      {
        id: "fix.steps",
        category: "Scope",
        value: "Reproduction steps",
        reason: "The issue needs to be reproducible.",
        question: "What steps trigger the issue?",
        affects: ["Diagnosis", "Estimate", "Testing"],
        known: /steps|when |click|after |open |tap |press /i,
      },
      {
        id: "fix.expected",
        category: "Acceptance",
        value: "Expected behaviour",
        reason: "A fix needs a clear success condition.",
        question: "What should happen instead?",
        affects: ["Diagnosis", "Fix", "Testing"],
        known:
          /expected|instead of|should (?:show|open|display|redirect|load)|supposed/i,
      },
      {
        id: "fix.environment",
        canWait: true,
        category: "Constraint",
        value: "Affected environment",
        reason: "The cause may depend on the environment.",
        question: "Which browser or device is affected?",
        affects: ["Diagnosis", "Testing"],
        known: /safari|chrome|firefox|ios|android|edge\b|windows|macos/i,
      },
    ],
  },
  {
    when: ({ slow, bug }) => slow && !bug,
    work: speed,
    decisions: [
      {
        id: "speed.view",
        category: "Scope",
        value: "Slow page or action",
        reason: "Different pages are slow for different reasons.",
        question: "Which page or action is slow?",
        affects: ["Diagnosis", "Estimate", "Testing"],
        known:
          /\b(?:dashboard|checkout|home ?page|login|search|gallery|reports?|(?:product|landing|category) pages?)\b/i,
      },
      {
        id: "speed.conditions",
        canWait: true,
        category: "Constraint",
        value: "Where it is slow",
        reason: "Speed has to be measured under the same conditions.",
        question: "On which devices and connections is it slow?",
        affects: ["Diagnosis", "Testing"],
        known: /\b(?:mobile|phones?|desktop|laptop|tablet|[345]g|wi-?fi)\b/i,
      },
    ],
  },
  {
    when: ({ site, claims, says }) =>
      site &&
      !claims.some(
        (c) =>
          c.category === "Exclusion" &&
          /payment|checkout|sales|purchase/i.test(c.value),
      ) &&
      says(
        /brand|shop|clothing|product|fashion|catalog|bakery|retail|\bsell(?:s|ing)?\b/i,
      ),
    work: new RegExp(
      wholeSite.source +
        "|\\bpayments?\\b|checkout|\\bcart\\b|(?:buy|sell) online",
      "i",
    ),
    decisions: [
      {
        id: "site.sales",
        category: "Scope",
        value: "Online sales",
        reason: "Selling online changes both effort and the checkout workflow.",
        question: "Should visitors be able to buy online or only browse?",
        affects: ["Catalogue", "Checkout", "Estimate", "Timeline"],
        known:
          /checkout|purchase|buy online|payments?|online store|e-?commerce|sell online|showcase only|browse only/i,
      },
    ],
  },
  {
    // "Build a modern website" never says what the site is for.
    when: ({ site, claims }) =>
      site &&
      claims.filter(
        (c) =>
          ["Deliverable", "Feature", "Scope"].includes(c.category) &&
          c.evidence.length,
      ).length < 2,
    work: wholeSite,
    decisions: [
      {
        id: "site.features",
        category: "Scope",
        value: "Site features",
        reason: "The required functions decide most of the build effort.",
        question: "What should visitors be able to do on the site?",
        affects: ["Features", "Design", "Testing", "Estimate"],
      },
    ],
  },
  {
    when: ({ site }) => site,
    work: wholeSite,
    decisions: [
      {
        id: "site.pages",
        category: "Scope",
        value: "Page list",
        reason: "Page count affects layout and effort.",
        question: "Which pages should the website include?",
        affects: ["Design", "Content", "Estimate"],
        known: /pages?\b|one[- ]page|single[- ]page|home,|about us/i,
      },
      {
        id: "site.content",
        canWait: true,
        category: "Responsibility",
        value: "Content owner",
        reason: "Missing content can delay launch.",
        question: "Who will provide the website copy and brand assets?",
        affects: ["Content", "Launch"],
        known: /content|photos|copy|assets|text|branding/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(/payments?|checkout|online store|e-?commerce|(?:buy|sell) online/i),
    decisions: [
      {
        id: "store.provider",
        after: ["site.sales"],
        category: "Constraint",
        value: "Payment provider",
        reason: "Provider choice changes integration work.",
        question: "Which payment provider should we integrate?",
        affects: ["Integration", "Testing", "Cost"],
        known:
          /stripe|razorpay|paypal|paytm|phonepe|cashfree|payu\b|ccavenue|adyen|braintree|\bsquare\b|provider/i,
      },
    ],
  },
  {
    when: ({ doing }) => doing(sales),
    decisions: [
      {
        id: "store.delivery",
        after: ["site.sales"],
        category: "Constraint",
        value: "Order delivery",
        reason: "Delivery areas and charges change the checkout.",
        question:
          "How will orders reach customers, and which areas do you serve?",
        affects: ["Checkout", "Testing"],
        known:
          /shipping|courier|pick-?up|collect(?:ion)? (?:from|in)|digital (?:products?|downloads?)|deliver(?:y|ed)? (?:to|within|across|area|charges?|fees?)/i,
      },
    ],
  },
  {
    when: ({ doing }) => doing(/google login|google sign/i),
    decisions: [
      {
        id: "login.linking",
        category: "Scope",
        value: "Account linking",
        reason: "Existing users may need account continuity.",
        question: "How should Google sign-in work for existing accounts?",
        affects: ["Login", "Data", "Testing"],
        known: /link (?:the )?accounts|account linking/i,
      },
    ],
  },
  {
    // "I will provide the logo" is not design work.
    when: ({ doing }) =>
      doing(/logo|brochure|brand kit|poster|illustration|flyer/i),
    decisions: [
      {
        id: "design.formats",
        category: "Deliverable",
        value: "File formats",
        reason: "Handoff depends on the intended use.",
        question: "Which file formats do you need?",
        affects: ["Handoff", "Design"],
        known: /png|svg|jpg|pdf|eps|format/i,
      },
      {
        id: "design.use",
        category: "Constraint",
        value: "Intended use",
        reason: "Print, screens and signs need different sizes and colours.",
        question: "Where will the design be used, such as print, web or signs?",
        affects: ["Design", "Handoff", "Estimate"],
        known:
          /\b(?:print(?:ed|ing)?|web(?:site)?|social media|instagram|signs?|signage|packaging|business cards?|t-?shirts?|app icon|merch(?:andise)?)\b/i,
      },
      {
        id: "design.references",
        canWait: true,
        category: "Constraint",
        value: "Brand references",
        reason: "Existing colours, fonts or examples limit the design.",
        question: "Which brand colours, fonts or examples should it follow?",
        affects: ["Design", "Revisions"],
        known:
          /\b(?:colou?rs?|fonts?|references?|sketch(?:es)?|brand (?:guide\w*|kit|book)|style guide|examples?)\b/i,
      },
      {
        id: "design.approver",
        canWait: true,
        category: "Responsibility",
        value: "Design approval",
        reason: "Several reviewers can add revision rounds.",
        question: "Who will approve the final design?",
        affects: ["Approval"],
        known: /\bapprov\w+|sign(?:s|ed)? off|final say\b/i,
      },
    ],
  },
  {
    // A feature for an existing app does not reopen its platforms.
    when: ({ doing }) =>
      doing(
        /\b(?:mobile|android|ios|iphone|ipad|phone)\b.*\bapp(?:lication)?s?\b|\bapp(?:lication)?s? for (?:android|ios|iphones?|phones?|mobiles?)\b|\bneed an? (?:android|ios)\b/i,
        /\bexisting\b|\b(?:to|in|into|inside|on) (?:the|our|my|your|this)\b.*\bapp(?:lication)?\b/i,
      ),
    decisions: [
      {
        id: "app.platforms",
        category: "Constraint",
        value: "Platforms",
        reason: "Each platform adds building, testing and publishing work.",
        question: "Which platforms should the app support?",
        affects: ["Development", "Testing", "Estimate"],
        known:
          /\b(?:android|ios|iphones?|ipad|both platforms|cross[- ]platform|flutter|react native)\b/i,
      },
      {
        id: "app.accounts",
        category: "Scope",
        value: "User accounts",
        reason: "Accounts add sign-in, stored data and support work.",
        question: "How will people sign in to the app, if at all?",
        affects: ["Features", "Data", "Security"],
        known:
          /\b(?:log|sign)[- ]?(?:in|on|up)\b|\b(?:accounts?|regist\w+|otp|guests?)\b/i,
      },
      {
        id: "app.publishing",
        canWait: true,
        category: "Responsibility",
        value: "Store publishing",
        reason: "The app stores need a paid account and a review.",
        question: "Who will own the app store accounts and publish the app?",
        affects: ["Launch"],
        known:
          /\b(?:app store|play store|google play|publish\w*|testflight|store accounts?)\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(
        /\bapis?\b|\bintegrat\w+|\b(?:connect|sync)\w*\b.*\b(?:to|with|and)\b/i,
        /\b(?:log|sign)[- ]?(?:in|on|up)\b|payment|stripe|razorpay|paypal|checkout|chat ?bot/i,
      ),
    decisions: [
      {
        id: "api.data",
        category: "Scope",
        value: "Data exchanged",
        reason: "Each kind of record needs its own mapping and tests.",
        question: "Which data should move, and in which direction?",
        affects: ["Development", "Testing", "Estimate"],
        known:
          /\b(?:contacts?|customers?|invoices?|orders?|products?|stock|inventory|records?|one[- ]way|two[- ]way|both ways)\b/i,
      },
      {
        id: "api.access",
        category: "Responsibility",
        value: "System access",
        reason: "Work cannot start without access and documentation.",
        question: "Who will provide access and documentation for each system?",
        affects: ["Start date", "Development"],
        known:
          /\b(?:credentials?|api keys?|documentation|api docs|sandbox|admin access)\b/i,
      },
      {
        id: "api.timing",
        category: "Constraint",
        value: "Update timing",
        reason: "Live updates need a different design from a daily job.",
        question: "How quickly must changes appear in the other system?",
        affects: ["Architecture", "Cost"],
        known:
          /\b(?:real[- ]?time|instant(?:ly)?|live|daily|hourly|nightly|weekly|schedul\w+|every (?:\d+|hour|day|night|week))\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(
        /\b(?:articles?|blog posts?|copywriting|product descriptions?|newsletters?|e-?books?|website copy|case studies)\b/i,
        /\bsign[- ]?up|subscri\w+|\b(?:form|page|section|plugin)\b/i,
      ),
    decisions: [
      {
        id: "content.length",
        category: "Scope",
        value: "Length",
        reason: "Length sets most of the writing time.",
        question: "How long should each piece be?",
        affects: ["Writing", "Estimate", "Timeline"],
        known: /\b\d[\d,]*\s*-?\s*(?:words?|pages?|characters?|minutes?)\b/i,
      },
      {
        id: "content.audience",
        canWait: true,
        category: "Scope",
        value: "Audience and tone",
        reason: "The reader decides the depth and style.",
        question: "Who is it for, and what tone should it have?",
        affects: ["Writing", "Revisions"],
        known:
          /\b(?:tone|audience|readers?|beginners?|experts?|formal|casual|friendly|professional)\b/i,
      },
      {
        id: "content.sources",
        canWait: true,
        category: "Responsibility",
        value: "Source material",
        reason: "Research takes time unless facts are supplied.",
        question: "Who will supply the facts and source material?",
        affects: ["Research", "Estimate"],
        known:
          /\b(?:sources?|research|interviews?|outlines?|notes|transcripts?)\b/i,
      },
    ],
  },
  {
    // A dashboard inside a product shows that product's own data.
    when: (f) => reporting(f) && !f.says(/\b(?:app|website|site|platform)\b/i),
    decisions: [
      {
        id: "dashboard.source",
        category: "Constraint",
        value: "Data source",
        reason: "Connecting and cleaning the data can be most of the work.",
        question: "Where does the dashboard's data come from today?",
        affects: ["Integration", "Data", "Estimate"],
        known:
          /\b(?:spreadsheets?|excel|google sheets?|database|sql|csv|crm|erp|shopify|google analytics|api)\b/i,
      },
    ],
  },
  {
    when: reporting,
    decisions: [
      {
        id: "dashboard.figures",
        category: "Scope",
        value: "Figures shown",
        reason: "Each figure needs an agreed definition.",
        question: "Which figures should the dashboard show?",
        affects: ["Design", "Data", "Testing"],
        known:
          /\b(?:metrics?|kpis?|revenue|conversions?|totals?|charts? (?:of|for)|number of)\b/i,
      },
      {
        id: "dashboard.viewers",
        category: "Constraint",
        value: "Who can see it",
        reason: "Different views for different people add permissions.",
        question: "Who will use it, and may everyone see the same data?",
        affects: ["Security"],
        known:
          /\b(?:roles?|permissions?|admins? only|only (?:me|us|admins?))\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(
        /\bbookings?\b|\b(?:appointments?|reservations?)\b|\bbook (?:online|an?|classes|class|appointments?|tables?|rooms?|slots?|tickets?|trainers?|personal|sessions?)\b/i,
      ),
    decisions: [
      {
        id: "booking.rules",
        category: "Scope",
        value: "Booking rules",
        reason: "Limits, changes and cancellations are most of the logic.",
        question:
          "What are the rules for availability, changes and cancellations?",
        affects: ["Features", "Testing", "Estimate"],
        known: /\b(?:cancel\w*|reschedul\w*|time ?slots?|opening hours)\b/i,
      },
      {
        id: "booking.payment",
        category: "Scope",
        value: "Paying for bookings",
        reason: "Taking money with a booking adds payments and refunds.",
        question: "When do customers pay for a booking?",
        affects: ["Payments", "Testing"],
        known: /\b(?:pay\w*|deposits?|free|checkout)\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(/\bchat ?bots?\b|\bAI (?:assistant|agent|chat)\b|\bLLM\b|\bGPT\b/i),
    decisions: [
      {
        id: "chatbot.knowledge",
        category: "Constraint",
        value: "Answer source",
        reason: "Its answers are only as good as the material behind them.",
        question: "What information should the chatbot answer from?",
        affects: ["Content", "Testing", "Estimate"],
        known:
          /\b(?:faqs?|knowledge base|help (?:articles|centre|center)|documents?|manuals?|product data)\b/i,
      },
      {
        id: "chatbot.handover",
        canWait: true,
        category: "Scope",
        value: "Unanswered questions",
        reason: "People need a way forward when it cannot help.",
        question: "What should happen when the chatbot cannot answer?",
        affects: ["Features", "Support"],
        known: /\b(?:human|hand ?over|escalat\w+|live agent|support ticket)\b/i,
      },
      {
        id: "chatbot.costs",
        canWait: true,
        category: "Responsibility",
        value: "AI running costs",
        reason: "The AI provider charges for every conversation.",
        question: "Who will pay the AI provider's running costs?",
        affects: ["Cost"],
        known:
          /\b(?:running costs?|usage costs?|api costs?|our own api key)\b/i,
      },
    ],
  },
  {
    when: moving(pages + "|app|data|database|hosting|email"),
    decisions: [
      {
        id: "move.content",
        category: "Scope",
        value: "What moves across",
        reason:
          "Old products, orders and accounts each need their own transfer.",
        question: "Which content, products and accounts must move across?",
        affects: ["Data", "Testing", "Estimate"],
        known:
          /\b(?:all (?:the |our )?(?:content|pages|posts|products|data)|everything|orders?|customers?|only the)\b/i,
      },
    ],
  },
  {
    when: moving(pages),
    decisions: [
      {
        id: "move.links",
        canWait: true,
        category: "Constraint",
        value: "Old page links",
        reason: "Changed addresses can lose visitors and search ranking.",
        question: "What should happen to the old page links?",
        affects: ["Launch", "Search ranking"],
        known: /\b(?:redirects?|same urls?|old (?:urls?|links?))\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(/\bSEO\b|\bsearch ranking|\brank (?:on|in|for)\b/i),
    decisions: [
      {
        id: "seo.targets",
        category: "Scope",
        value: "Search targets",
        reason: "The work depends on what people should find you for.",
        question: "Which searches, services or places should bring visitors?",
        affects: ["Research", "Content", "Estimate"],
        known: /\b(?:keywords?|search terms?|local seo|near me)\b/i,
      },
      {
        id: "seo.access",
        category: "Responsibility",
        value: "Site and analytics access",
        reason: "Changes and results both need access.",
        question: "Who will give access to the site and its analytics?",
        affects: ["Start date", "Reporting"],
        known: /\b(?:search console|analytics|admin access|credentials?)\b/i,
      },
    ],
  },
  {
    when: ({ doing }) =>
      doing(/\bautomat\w+|\bscrap(?:e|er|ing)\b|\bzapier\b/i),
    decisions: [
      {
        id: "automation.trigger",
        category: "Scope",
        value: "What starts it",
        reason: "The trigger decides how it is built and hosted.",
        question: "What should start it, and how often will it run?",
        affects: ["Development", "Hosting", "Estimate"],
        known:
          /\b(?:daily|weekly|monthly|hourly|when(?:ever)?|every (?:\d+|time|hour|day|week|month|morning|night)|each (?:time|day|week|month))\b/i,
      },
      {
        id: "automation.failures",
        canWait: true,
        category: "Constraint",
        value: "Failed runs",
        reason: "A silent failure can go unnoticed for weeks.",
        question: "Who should be told when a run fails?",
        affects: ["Testing", "Support"],
        known: /\b(?:alert|notify|if it fails|on failure|retry)\b/i,
      },
    ],
  },
];

function facts({ text, claims }: Context): Facts {
  const says = (pattern: RegExp) => pattern.test(text);
  const work = claims.filter(
    (c) =>
      ["Deliverable", "Feature"].includes(c.category) &&
      c.status === "Confirmed",
  );
  // One finding can hold two jobs: "Add Google login and fix the dashboard".
  // The rules read the start of each, so a huge finding cannot stall them.
  const actions = work.flatMap(({ value }) =>
    value
      .split(
        /\s+(?:and|then)\s+(?=(?:fix|repair|add|integrate|build|create|redesign|optimi[sz]e)\s)/i,
      )
      .map((action) => action.slice(0, 500)),
  );
  const doing = (kind: RegExp, except?: RegExp) =>
    actions.some(
      (action) =>
        kind.test(action) && !repair.test(action) && !except?.test(action),
    );
  const web = says(website);
  const bug = says(
    /\b(bug|fix|repair|crash|error|fails?|broken|not working|instead of)\b/i,
  );
  const create = says(/build|create|develop|new |need a |design a /i);
  const existing = bug || says(/existing|already|currently|our current/i);
  const slow = claims.some(
    (c) =>
      c.category !== "Exclusion" &&
      /\bslow(?:ly)?\b|\bspeed (?:\S+ ){0,3}up\b|\btakes too long\b/i.test(
        quoted(c),
      ),
  );
  // Tuning or moving a site does not reopen what the site contains.
  const partial =
    slow || doing(/\bSEO\b|\bmigrat\w+|\b(?:move|transfer|switch)\b.*\bto\b/i);
  return {
    text,
    claims,
    web,
    bug,
    slow,
    site:
      web &&
      !bug &&
      !says(/\b(add|integrate|enable|implement)\b/i) &&
      (create || !(existing || partial)),
    doing,
    says,
  };
}

export type Gap = Omit<Decision, "id" | "known"> & { decision: string };
// Decisions this request needs and has not covered. Each one names the decision
// it stands for, so an answer is never asked for twice.
export function gaps(context: Context): Gap[] {
  const f = facts(context);
  const settled = new Set(context.claims.map((c) => c.decision));
  return jobs
    .filter((job) => job.when(f))
    .flatMap((job) => job.decisions)
    .filter(({ id, known }) => !settled.has(id) && !known?.test(f.text))
    .map(({ id, known: _, ...gap }) => ({ ...gap, decision: id }));
}

const byId = new Map(
  jobs.flatMap((job) => job.decisions).map((d) => [d.id, d] as const),
);
export const decision = (id: string) => byId.get(id);
// The decisions that change this piece of work, by the same rules that raise
// them. A contact form is never held up by the payment provider.
export function decisionsAbout(task: string) {
  const f = facts({
    text: task,
    claims: [
      {
        id: "",
        category: "Feature",
        value: task,
        status: "Confirmed",
        reason: "",
        evidence: [{ quote: task, start: 0, end: 0 }],
      },
    ],
  });
  return new Set(
    jobs
      .filter((job) => (job.work ? job.work.test(task) : job.when(f)))
      .flatMap((job) => job.decisions)
      .map((d) => d.id),
  );
}
// The decisions an open finding stands for. "Maybe Stripe" half answers the
// payment provider, so it holds up the same work as an unanswered question.
export function decisionsOf(c: Claim) {
  if (c.decision) return [c.decision];
  const value = c.value.trim().toLowerCase();
  const all = [...byId.values()];
  const named = all.find((d) => d.value.toLowerCase() === value);
  if (named) return [named.id];
  if (c.status !== "Unclear") return [];
  return all
    .filter(
      (d) =>
        // An unsure remark is often filed under Scope, whatever it is about.
        [d.category, "Scope"].includes(c.category) && d.known?.test(c.value),
    )
    .map((d) => d.id);
}
