import assert from "node:assert/strict";
import { test } from "node:test";
import { transcribe, validateFile } from "../media";
import { span } from "../src/extract";
import { accept, join, kindOf, locate } from "../src/origin";
import { mp4Duration } from "../src/understand/video";

function box(tag: string, payload: Buffer) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(header.length + payload.length);
  header.write(tag, 4);
  return Buffer.concat([header, payload]);
}
function movie(seconds: number, version = 0) {
  const metadata = Buffer.alloc(32);
  metadata[0] = version;
  if (version === 1) {
    metadata.writeUInt32BE(1000, 20);
    metadata.writeBigUInt64BE(BigInt(seconds * 1000), 24);
  } else {
    metadata.writeUInt32BE(1000, 12);
    metadata.writeUInt32BE(seconds * 1000, 16);
  }
  return Buffer.concat([
    box("ftyp", Buffer.from("isom")),
    box("moov", box("mvhd", metadata)),
  ]);
}

test("video acceptance requires a bounded MP4 with valid duration metadata", () => {
  assert.equal(kindOf("walkthrough.mp4", "audio/mp4"), "video/mp4");
  assert.ok(accept(true).includes(".mp4"));
  assert.ok(!accept(false).includes(".mp4"));
  assert.equal(mp4Duration(movie(6)), 6);
  assert.equal(mp4Duration(movie(60, 1)), 60);
  assert.ok(validateFile("video/mp4", movie(60, 1)));
  assert.ok(validateFile("video/mp4", movie(180)));
  assert.ok(!validateFile("video/mp4", movie(180.5)));
  // Video may be larger than other files.
  const padded = (mb: number) =>
    Buffer.concat([movie(170), box("free", Buffer.alloc(mb * 1024 * 1024))]);
  assert.ok(validateFile("video/mp4", padded(11)));
  assert.ok(!validateFile("video/mp4", padded(12)));
  assert.ok(!validateFile("audio/mp4", padded(8)));
  assert.ok(!validateFile("video/mp4", movie(6).subarray(0, -3)));
  assert.ok(!validateFile("video/mp4", movie(0)));
});

test("video evidence distinguishes spoken requirements from visible text and never invents times", async () => {
  const segments = await transcribe(
    "video/mp4",
    movie(8),
    async (prompt, _, schema, media) => {
      assert.match(prompt, /Do not describe images, layout, design choices/);
      assert.match(JSON.stringify(schema), /frame-text/);
      assert.match(JSON.stringify(media), /video\/mp4/);
      return [
        { location: 0.5, channel: "speech", text: "Add a contact form." },
        { location: 4, channel: "frame-text", text: "No checkout." },
        { location: 10, channel: "frame-text", text: "Budget [illegible]." },
      ];
    },
  );
  assert.equal(segments[2].location, null);
  assert.equal(segments[2].text, "Budget [unclear].");
  const parts = [{ name: "walkthrough.mp4", kind: "video/mp4", segments }];
  const source = join(parts);
  const quote = "No checkout.";
  assert.equal(
    locate(parts, [span(source, source.indexOf(quote), quote)]),
    "walkthrough.mp4 · 0:04 · Frame text",
  );
});
