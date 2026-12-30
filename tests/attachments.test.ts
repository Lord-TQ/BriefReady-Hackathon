import assert from "node:assert/strict";
import { test } from "node:test";
import { transcribe, validateFile } from "../media";
import { accept, join, kindOf, locate, typed, type Part } from "../src/origin";
import { semantic } from "../gemini";
import { analyse, sections, tasks } from "../src/pipeline";
import { span } from "../src/extract";
import { mergePdfPages } from "../src/understand/documents";

const voice: Part = {
  name: "voice.m4a",
  kind: "audio/mp4",
  segments: [
    { location: 0, text: "Hi 👋 it's Priya." },
    { location: 65, text: "Our budget is ₹40,000." },
  ],
};
const doc: Part = {
  name: "brief.docx",
  kind: kindOf("brief.docx", ""),
  segments: [{ location: 0, text: "Add a contact form." }],
};
test("browser file types map to what the server accepts", () => {
  // The types Edge reports for these files.
  assert.equal(kindOf("memo.m4a", "audio/x-m4a"), "audio/mp4");
  assert.equal(kindOf("clip.WEBM", "video/webm"), "audio/webm");
  assert.equal(kindOf("PTT-1.opus", "audio/ogg"), "audio/ogg");
  assert.match(kindOf("brief.docx", ""), /wordprocessingml/);
  // Recordings have no extension.
  assert.equal(kindOf("Voice note", "audio/webm;codecs=opus"), "audio/webm");
  for (const [name, type] of [
    ["old.doc", "application/msword"],
    ["page.html", "text/html"],
    ["constructor", ""],
  ])
    assert.equal(kindOf(name, type), "");
});

test("audio retains cue order and flags inaudible words without inventing timestamps", async () => {
  const segments = await transcribe(
    "audio/wav",
    Buffer.from("mock"),
    async (prompt) => {
      assert.match(prompt, /Keep language switches/);
      assert.match(prompt, /both the old statement and its correction/);
      return [
        { location: 1.25, text: "Budget तीस हज़ार रुपये." },
        { location: null, text: "[inaudible words]" },
        { location: 0.5, text: "Correction: budget चालीस हज़ार रुपये." },
        { location: 4, text: "[background noise]" },
        { location: 6, text: "ऑनलाइन payment नको." },
      ];
    },
  );
  assert.deepEqual(segments, [
    { location: 1.25, text: "Budget तीस हज़ार रुपये." },
    { location: null, text: "[unclear]" },
    { location: null, text: "Correction: budget चालीस हज़ार रुपये." },
    { location: 6, text: "ऑनलाइन payment नको." },
  ]);
});

test("diarized voices use generic, stable labels and never establish approved work", async () => {
  const segments = await transcribe(
    "audio/wav",
    Buffer.from("mock"),
    async () => [
      { location: 0, text: "Add checkout.", speaker: 4 },
      { location: 2.5, text: "Keep the dashboard.", speaker: 7 },
      { location: null, text: "Add login.", speaker: null },
      { location: 6, text: "Add a contact form.", speaker: 4 },
    ],
  );
  assert.deepEqual(
    segments.map((s) => s.speakerLabel),
    ["Speaker 1", "Speaker 2", "Unknown speaker", "Speaker 1"],
  );
  const parts = [{ name: "meeting.wav", kind: "audio/wav", segments }];
  const source = join(parts);
  assert.match(source, /^Speaker 1: Add checkout\.\nSpeaker 2:/);
  assert.equal(tasks(analyse(source).claims).length, 0);
  const proposed = [
    {
      category: "Feature",
      value: "Checkout",
      quote: "Add checkout",
      status: "Confirmed",
      reason: "",
      question: "",
    },
  ];
  const responses = [proposed, [], { reject: [], omitted: false }];
  const result = await semantic(source, async () => responses.shift());
  assert.equal(
    result.extractionDiagnostics?.[0].issue.code,
    "unestablished-speaker-approval",
  );
  assert.equal(tasks(result.claims).length, 0);
});

test("OCR keeps original scripts and table rows and does not invent image positions", async () => {
  const segments = await transcribe(
    "image/png",
    Buffer.from("mock"),
    async (prompt) => {
      assert.match(prompt, /Read each column in reading order/);
      assert.match(
        prompt,
        /Never guess characters, positions or missing table cells/,
      );
      return [
        { location: 30, text: "REQ-01 | Add dashboard" },
        { location: null, text: "बजट | ₹२५,०००" },
        { location: 1250, text: "Owner | [illegible initials]" },
        { location: -5, text: "No checkout" },
      ];
    },
  );
  assert.deepEqual(segments, [
    { location: 3, text: "REQ-01 | Add dashboard" },
    { location: null, text: "बजट | ₹२५,०००" },
    { location: null, text: "Owner | [unclear]" },
    { location: null, text: "No checkout" },
  ]);
  const part = { name: "client-notes.png", kind: "image/png", segments };
  const source = join([part]);
  const quote = "बजट | ₹२५,०००";
  assert.equal(
    locate([part], [span(source, source.indexOf(quote), quote)]),
    "client-notes.png · Location unavailable",
  );
});

test("mixed PDFs preserve local pages and require review for missing scan results", () => {
  const pdf = {
    pageCount: 3,
    textPages: [{ location: 1, text: "Budget ₹40,000." }],
  };
  const segments = mergePdfPages(pdf, [
    { location: 2, text: "Budget ₹30,000." },
    { location: 1, text: "Budget ₹90,000." },
    { location: 2, text: "Client supplies the photos." },
  ]);
  assert.deepEqual(segments, [
    { location: 1, text: "Budget ₹40,000." },
    { location: 2, text: "Budget ₹30,000.\nClient supplies the photos." },
    { location: 3, text: "[unclear]" },
  ]);
  assert.throws(
    () => mergePdfPages(pdf, [{ location: 4, text: "Budget ₹90,000." }]),
    /outside the attached PDF/,
  );
  const source = join([
    { name: "contract.pdf", kind: "application/pdf", segments },
  ]);
  const budgets = analyse(source).claims.filter(
    ({ category }) => category === "Budget",
  );
  assert.equal(budgets.length, 2);
  assert.ok(budgets.every(({ status }) => status === "Unclear"));
});
test("audio and images are offered only when Gemini is available", () => {
  assert.equal(accept(false), ".txt,.md,.docx,.pdf");
  assert.match(accept(true), /\.webp.*\.m4a/);
});
test("webp is accepted and another RIFF file is not mistaken for it", () => {
  const riff = (s: string) => Buffer.from("RIFF\0\0\0\0" + s + "VP8 ");
  assert.ok(validateFile("image/webp", riff("WEBP")));
  assert.ok(!validateFile("image/webp", riff("WAVE")));
  assert.ok(validateFile("audio/wav", riff("WAVE")));
});
test("image positions become percentages and audio stays in seconds", async () => {
  const reply = async () => [{ location: 160, text: "Hello" }];
  const at = async (mime: string) =>
    (await transcribe(mime, Buffer.from("x"), reply))[0].location;
  assert.equal(await at("image/png"), 16);
  assert.equal(await at("audio/mp4"), 160);
  // A photo without words is an empty transcript, not a provider failure.
  assert.deepEqual(
    await transcribe("image/png", Buffer.from("x"), async () => []),
    [],
  );
});
test("findings point to the attachment they came from", () => {
  const parts = [typed("Build a website for my salon."), voice, doc];
  const source = join(parts);
  const { claims } = analyse(source);
  const from = (category: string) => {
    const claim = claims.find(
      (c) => c.category === category && c.status === "Confirmed",
    )!;
    for (const e of claim.evidence)
      assert.equal(Array.from(source).slice(e.start, e.end).join(""), e.quote);
    return locate(parts, claim.evidence);
  };
  assert.equal(from("Deliverable"), "Typed message");
  assert.equal(from("Budget"), "voice.m4a · 1:05");
  assert.equal(from("Feature"), "brief.docx");
  // A single attachment still identifies the evidence source.
  assert.equal(
    locate([voice], [{ quote: "Hi", start: 0, end: 2 }]),
    "voice.m4a · 0:00",
  );
});
test("attachments that disagree stay open", () => {
  const { claims } = analyse(
    join([typed("Build a website. My budget is ₹25,000."), voice]),
  );
  const budget = claims.filter((c) => c.category === "Budget");
  assert.ok(budget.length && budget.every((c) => c.status === "Unclear"));
  assert.doesNotMatch(
    sections(claims).find((s) => s.title === "Budget")!.body,
    /\d/,
  );
});
// Replies with these claims, then a review that rejects nothing.
const model = (
  ...claims: [category: string, value: string, quote: string][]
) => {
  let calls = 0;
  return async () =>
    calls++
      ? { reject: [], omitted: false }
      : claims.map(([category, value, quote]) => ({
          category,
          value,
          quote,
          status: "Confirmed",
          reason: "",
          question: "",
        }));
};
test("a budget Gemini leaves out still counts as a conflict", async () => {
  const source =
    "Build a website 👋.\nMy budget is $2,000.\nBudget $2,500\nLaunch 12 March 2027";
  const { claims, questions } = await semantic(
    source,
    model(
      ["Budget", "$2,500", "Budget $2,500"],
      ["Timeline", "Launch 12 March 2027", "Launch 12 March 2027"],
    ),
  );
  const budgets = claims.filter((c) => c.category === "Budget");
  assert.deepEqual(
    budgets.map((c) => c.status),
    ["Unclear", "Unclear"],
  );
  for (const { evidence } of budgets)
    for (const e of evidence)
      assert.equal(Array.from(source).slice(e.start, e.end).join(""), e.quote);
  assert.match(questions[0].question!, /Which budget/);
  // Unrelated findings are untouched.
  assert.equal(
    claims.find((c) => c.category === "Timeline")!.status,
    "Confirmed",
  );
});
test("the review cannot settle a conflict by rejecting one side", async () => {
  const source = "My budget is $2,000.\nBudget $2,500";
  let seen: { quote: string }[] = [];
  let calls = 0;
  const { claims } = await semantic(source, async (_, input) => {
    if (!calls++)
      return [
        {
          category: "Budget",
          value: "$2,500",
          quote: "Budget $2,500",
          status: "Confirmed",
          reason: "",
          question: "",
        },
      ];
    seen = (input as { claims: typeof seen }).claims;
    return {
      reject: [seen.findIndex((c) => c.quote.includes("2,000"))],
      omitted: false,
    };
  });
  assert.equal(seen.length, 2);
  assert.deepEqual(
    claims.filter((c) => c.category === "Budget").map((c) => c.status),
    ["Unclear", "Unclear"],
  );
});
test("Gemini's reading stands when it accounts for both values", async () => {
  const replaced = await semantic(
    "Our budget was $2,000. Finance has now approved $2,500 instead.",
    model(["Budget", "$2,500", "Finance has now approved $2,500 instead"]),
  );
  assert.equal(
    replaced.claims.find((c) => c.category === "Budget")!.status,
    "Confirmed",
  );
  const { claims } = await semantic(
    "Photos arrive by 1 March 2027.\nLaunch by 12 March 2027.",
    model(
      [
        "Responsibility",
        "Photos by 1 March 2027",
        "Photos arrive by 1 March 2027",
      ],
      ["Timeline", "Launch by 12 March 2027", "Launch by 12 March 2027"],
    ),
  );
  assert.equal(
    claims.find((c) => c.category === "Timeline")!.status,
    "Confirmed",
  );
});
