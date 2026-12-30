import { codebaseGuidance } from "../src/generate/codebaseGuidance";
import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { inspectRepository } from "../src/understand/codebase";
import { codebaseSchema } from "../src/understand/codeContract";
import { analyse } from "../src/pipeline";
async function scan(request: string, files?: number) {
  const zip = new JSZip()
    .file(
      "src/routes.ts",
      "import {checkout as pay} from './shop';\napp.get(`/checkout/${id}`,pay);\npay()",
    )
    .file(
      "src/shop.ts",
      "export function checkout(){}\nfunction cashOnDelivery(){}",
    )
    .file("src/shop.config.ts", "export default {dashboard:true}")
    .file("src/signin.ts", "signInWithGoogle()");
  return inspectRepository(
    { kind: "zip", bytes: await zip.generateAsync({ type: "nodebuffer" }) },
    request,
    {
      claims: analyse(request).claims,
      ...(files ? { limits: { files } } : {}),
    },
  );
}
test("change records retain clauses and actions across languages", async () => {
  for (const [request, expected] of [
    [
      "Google login add karo aur COD hata do.",
      ["Add:Google login", "Remove:Cash on delivery"],
    ],
    ["Existing payment system change mat karna.", ["Preserve:payment"]],
    ["Checkout चा वेग सुधारायचा आहे.", ["Modify:Checkout"]],
    [
      "Dashboard redesign karo lekin backend same rehne do.",
      ["Modify:dashboard", "Preserve:Backend"],
    ],
    ["लॉगिन जोड़ना है और पेमेंट हटाओ।", ["Add:authentication", "Remove:payment"]],
    ["डॅशबोर्ड बदलू नका", ["Preserve:dashboard"]],
    ["Do not remove checkout.", ["Preserve:Checkout"]],
    ["Maybe add checkout.", []],
    ["Do not add login.", []],
  ] as const) {
    const r = await scan(request);
    assert.deepEqual(
      r.changes?.map((c) => c.action + ":" + c.feature),
      expected,
      request,
    );
    for (const c of r.changes!) {
      assert.equal(
        Array.from(request).slice(c.source.start, c.source.end).join(""),
        c.source.quote,
      );
      assert.equal(c.snapshot, r.repository.snapshot);
      assert.equal(c.reviewRequired, true);
    }
  }
});
test("route templates, imported calls, config flags and forged references", async () => {
  const r = await scan("Improve checkout. Add dashboard.");
  assert.equal(r.imports?.[0].to, "src/shop.ts");
  assert.ok(
    r.observed.some((x) => x.value === "GET /checkout/:id" && x.line === 2),
  );
  assert.ok(r.observed.some((x) => x.excerpt === "pay" && x.kind === "call"));
  assert.equal(r.changes?.[1].grade, "indirect");
  assert.ok(r.changes?.[0].evidence.length);
  for (const bad of [
    { evidence: ["E9999"] },
    { snapshot: "0".repeat(64) },
    { files: ["other.ts"] },
  ])
    assert.equal(
      codebaseSchema.safeParse({
        ...r,
        changes: [{ ...r.changes![0], ...bad }],
      }).success,
      false,
    );
  const { changes, imports, ...legacy } = r;
  assert.ok(codebaseSchema.safeParse(legacy).success);
});

import { transcribe } from "../media";
test("A PCM transcript cannot seek beyond the end of the recording", async () => {
  const wav = Buffer.alloc(44 + 16000);
  wav.write("RIFF");
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt32LE(16000, 28);
  wav.write("data", 36);
  wav.writeUInt32LE(16000, 40);
  const [seg] = await transcribe("audio/wav", wav, async () => [
    { location: 254, text: "Contact form" },
  ]);
  assert.equal(seg.location, null);
  assert.equal(seg.text, "Contact form");
});

test("technical guidance keeps snapshot evidence and asks about bounded coverage", async () => {
  const request = "Improve checkout.";
  const snapshot = await scan(request);
  const guidance = codebaseGuidance(snapshot, request, analyse(request).claims);
  assert.equal(guidance?.snapshot, snapshot.repository.snapshot);
  assert.ok(guidance?.items[0].evidence.length);
  assert.ok(guidance?.items[0].linked.includes("src/routes.ts"));
  assert.equal(codebaseGuidance(snapshot, "Add dashboard.", []), undefined);
  assert.equal(
    codebaseGuidance(
      {
        ...snapshot,
        changes: [{ ...snapshot.changes![0], evidence: ["E9999"] }],
      },
      request,
      [],
    ),
    undefined,
  );
  const followup = codebaseGuidance(
    snapshot,
    "Remove cash on delivery.",
    [],
    true,
  );
  assert.equal(followup?.items[0].change.action, "Remove");
  assert.ok(followup?.items[0].change.reviewRequired);
  const partial = codebaseGuidance(await scan(request, 2), request, []);
  assert.equal(partial?.limited, true);
});
