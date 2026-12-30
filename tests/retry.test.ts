import assert from "node:assert/strict";
import { test } from "node:test";
import { geminiMetrics, requestGemini } from "../gemini";

const answer = (text: string) =>
  new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
  );
// Plays the given replies in order and counts the requests sent.
async function ask(...replies: (() => Response)[]) {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => replies[calls++]();
  try {
    const result = await requestGemini("", {}, {}).catch((e: Error) => e);
    return { calls, result };
  } finally {
    globalThis.fetch = real;
  }
}
const fails = (status: number) => () => new Response("", { status });
const drops = (name: string) => () => {
  throw new DOMException("", name);
};
const works = () => answer("[1]");

test("a passing Gemini failure is retried once", async () => {
  for (const failure of [
    fails(503),
    fails(500),
    drops("TimeoutError"),
    drops("NetworkError"),
    () => answer("not JSON"),
    () => new Response("{}"),
  ])
    assert.deepEqual(await ask(failure, works), { calls: 2, result: [1] });
});
test("a second failure is reported instead of retried again", async () => {
  const { calls, result } = await ask(fails(503), fails(503), works);
  assert.equal(calls, 2);
  assert.equal((result as Error).message, "Provider status 503");
});
test("a used-up quota or a refused request is not retried", async () => {
  for (const status of [400, 403, 429]) {
    const { calls, result } = await ask(fails(status), works);
    assert.equal(calls, 1);
    assert.equal((result as Error).message, "Provider status " + status);
  }
});
test("a working request is sent once", async () => {
  assert.deepEqual(await ask(works, works), { calls: 1, result: [1] });
});

test("provider measurements keep retries and token metadata scoped to a single caller", async () => {
  const original = globalThis.fetch;
  const replies = [
    new Response("", { status: 503 }),
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "[1]" }] } }],
        usageMetadata: {
          promptTokenCount: 20,
          candidatesTokenCount: 3,
          totalTokenCount: 25,
        },
      }),
    ),
  ];
  globalThis.fetch = async () => replies.shift()!;
  const stats = geminiMetrics();
  try {
    assert.deepEqual(await requestGemini("", {}, {}, undefined, stats), [1]);
    assert.deepEqual(stats, {
      attempts: 2,
      retries: 1,
      failedAttempts: 1,
      responsesWithUsage: 1,
      promptTokens: 20,
      outputTokens: 3,
      totalTokens: 25,
    });
    assert.equal(geminiMetrics().attempts, 0);
  } finally {
    globalThis.fetch = original;
  }
});
