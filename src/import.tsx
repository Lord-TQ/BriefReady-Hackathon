import { request, ServiceError } from "./api";
import { ask } from "./ui";
import React, { useState, useEffect, useRef } from "react";
import {
  Paperclip,
  Mic,
  Square,
  X,
  Loader2,
  AudioLines,
  Video,
  Image,
  FileText,
} from "lucide-react";
import {
  accept,
  join,
  kindOf,
  label,
  word,
  type Part,
  type Segment,
} from "./origin";
import { videoLimitSeconds } from "./understand/video";
import {
  mergePdfPages,
  wordSegments,
  type PdfPages,
} from "./understand/documents";
import {
  assessFile,
  decodeTextFile,
  fileLimit,
  requestLimit,
  unclearMarker,
} from "./understand/inputQuality";

// Leaves room for retries within the server's ten transcriptions per minute.
const most = 4;
type Item = Part & {
  id: number;
  file: File;
  cloud: boolean;
  error: string;
  pdf?: PdfPages;
  attempted?: boolean;
};

async function pdfText(file: File): Promise<PdfPages> {
  const pdf = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    if (doc.numPages > 30)
      throw new Error("Select a PDF of 30 pages or fewer.");
    const segments: Segment[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        )
        .join("")
        .trim();
      if (text) segments.push({ location: i, text });
    }
    return { pageCount: doc.numPages, textPages: segments };
  } finally {
    await task.destroy();
  }
}
async function wordText(file: File) {
  const { default: mammoth } = await import("mammoth");
  const { value } = await mammoth.convertToHtml({
    arrayBuffer: await file.arrayBuffer(),
  });
  const { body } = new DOMParser().parseFromString(value, "text/html");
  return wordSegments(body);
}
async function read(
  file: File,
  kind: string,
  available: boolean,
): Promise<Partial<Item>> {
  const fileIssue = assessFile(kind, file.size);
  if (fileIssue) return { error: fileIssue.message };
  try {
    if (kind === "text/plain") {
      if (file.size > 50000) return { error: "Choose a shorter text file." };
      let text: string;
      try {
        text = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
      } catch {
        return {
          error:
            "Cannot read this text file. Save it as UTF-8 or Unicode text and attach it again.",
        };
      }
      return text.trim()
        ? { segments: [{ location: 0, text }] }
        : { error: "This file has no text." };
    }
    if (kind === word) {
      const segments = await wordText(file);
      return segments.length
        ? { segments }
        : { error: "No text in this document. Attach its images instead." };
    }
    if (kind === "application/pdf") {
      const pdf = await pdfText(file);
      if (pdf.textPages.length === pdf.pageCount)
        return { segments: pdf.textPages };
      const missing = Array.from(
        { length: pdf.pageCount },
        (_, index) => index + 1,
      ).filter(
        (page) => !pdf.textPages.some(({ location }) => page === location),
      );
      return {
        cloud: available,
        pdf,
        error:
          "No selectable text on pages " +
          missing.join(", ") +
          ". " +
          (available
            ? "Send the PDF to Gemini to read those pages. Selectable text will be kept."
            : "Choose a text PDF."),
      };
    }
  } catch {
    return {
      error:
        "Cannot read this file. Check its format and password. PDFs can have up to 30 pages.",
    };
  }
  return available
    ? { cloud: true }
    : { error: "Audio, images and video need a Gemini key on the server." };
}
async function transcribe(item: Item): Promise<Partial<Item>> {
  const failed = "Could not transcribe. Check the file and connection.";
  try {
    const r = await request(
      "transcribe",
      {
        method: "POST",
        headers: { "Content-Type": item.kind, "X-Upload-Consent": "yes" },
        body: item.file,
      },
      // The server waits up to 75 seconds and may try twice.
      160000,
    );
    if (r.ok) {
      const segments: Segment[] = await r.json();
      if (
        !Array.isArray(segments) ||
        !segments.length ||
        segments.some(
          (s) =>
            !s ||
            typeof s.text !== "string" ||
            !s.text.trim() ||
            !(s.location === null || Number.isFinite(s.location)) ||
            (s.speakerLabel !== undefined &&
              typeof s.speakerLabel !== "string") ||
            (s.section !== undefined && typeof s.section !== "string"),
        )
      )
        return {
          error: "Incomplete transcription. Retry or remove this file.",
        };
      return {
        segments: item.pdf ? mergePdfPages(item.pdf, segments) : segments,
        error: "",
      };
    }
    if (r.status === 429)
      return { error: "Transcription limit reached. Retry in a minute." };
    const message = (await r.json().catch(() => null))?.error;
    return { error: typeof message === "string" ? message : failed };
  } catch (error) {
    return {
      error:
        error instanceof ServiceError ||
        (error instanceof Error &&
          error.message.startsWith("Gemini returned a page"))
          ? error.message
          : failed,
    };
  }
}

function Attachment({
  item,
  locked,
  onChange,
  onRemove,
}: {
  item: Item;
  locked: boolean;
  onChange: (segments: Segment[]) => void;
  onRemove: () => void;
}) {
  const [url, setUrl] = useState("");
  const [playbackError, setPlaybackError] = useState(false);
  const original = useRef<Segment[]>([]);
  useEffect(() => {
    if (!original.current.length && item.segments.length)
      original.current = item.segments;
  }, [item.segments]);
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const isAudio = item.kind.startsWith("audio"),
    isImage = item.kind.startsWith("image"),
    isVideo = item.kind === "video/mp4";
  const Icon = isAudio
    ? AudioLines
    : isImage
      ? Image
      : isVideo
        ? Video
        : FileText;
  useEffect(() => {
    const next = URL.createObjectURL(item.file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [item.file]);
  return (
    <section className="attachment" aria-label={item.name}>
      <div className="row">
        <strong>
          <Icon />
          {item.name}
        </strong>
        <button
          className="btn ghost"
          aria-label={"Remove " + item.name}
          disabled={locked}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      {url && (
        <a className="ref" download={item.name} href={url}>
          Download original
        </a>
      )}
      {playbackError && (
        <p role="alert">
          Playback unavailable. Check the original file on your device.
        </p>
      )}
      {isImage && url && <img src={url} alt={item.name} />}
      {isAudio && url && <audio ref={audio} controls src={url} />}
      {isVideo && url && (
        <video ref={video} controls preload="metadata" src={url} />
      )}
      <small>
        {Math.ceil(item.file.size / 1024)} KB ·{" "}
        {item.error
          ? "Needs attention"
          : item.segments.length
            ? "Ready for review"
            : item.cloud
              ? "Awaiting transcription"
              : "Reading file"}
      </small>
      {item.error && (
        <p role="alert" className="note warn">
          {item.error}
        </p>
      )}
      <div className="segments">
        {item.segments.map((s, i) => {
          const place =
            s.section ??
            (item.kind === word ? "Text" : label(item.kind, s.location));
          const start = s.location;
          const channel =
            s.channel === "frame-text"
              ? "Frame text"
              : s.channel === "speech"
                ? "Speech"
                : undefined;
          const cue = [place, channel, s.speakerLabel]
            .filter(Boolean)
            .join(" · ");
          return (
            <React.Fragment key={i}>
              {(isAudio || isVideo) && start !== null ? (
                <button
                  className="ref"
                  aria-label={"Play from " + place}
                  onClick={() => {
                    const player = audio.current ?? video.current;
                    if (!player) return;
                    player.currentTime = start;
                    player
                      .play()
                      .then(() => setPlaybackError(false))
                      .catch(() => setPlaybackError(true));
                  }}
                >
                  {cue}
                </button>
              ) : (
                <small>{cue.replace("Image · ", "")}</small>
              )}
              <div className="cue-review">
                {s.speakerLabel && (
                  <small>Speaker label · Identity unverified</small>
                )}
                {unclearMarker.test(s.text) && (
                  <small className="red">
                    Unclear passage · Check the source
                  </small>
                )}
                {original.current[i] && original.current[i].text !== s.text && (
                  <details>
                    <summary>Original extraction</summary>
                    <p dir="auto">{original.current[i].text}</p>
                  </details>
                )}
                {/* The wrapper holds a copy of the text so the box fits it. */}
                <div className="grow" data-text={s.text}>
                  <textarea
                    aria-label={"Review " + item.name + " segment " + (i + 1)}
                    rows={1}
                    dir="auto"
                    value={s.text}
                    onChange={(e) =>
                      onChange(
                        item.segments.map((x, j) =>
                          j === i ? { ...x, text: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
}

export function Importer({
  compact,
  available,
  used,
  onUse,
}: {
  compact?: boolean;
  available: boolean;
  // Length of the text these attachments are added to.
  used: number;
  onUse: (parts: Part[]) => void;
}) {
  const [open, setOpen] = useState(false),
    [items, setItems] = useState<Item[]>([]),
    [error, setError] = useState(""),
    [working, setWorking] = useState(""),
    [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    modal = useRef<HTMLDialogElement>(null),
    ids = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!recording) return;
    setElapsed(0);
    const timer = window.setInterval(
      () => setElapsed((v) => Math.min(videoLimitSeconds, v + 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [recording]);
  const locked = !!working || recording;
  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  function patch(id: number, change: Partial<Item>) {
    setItems((list) =>
      list.map((i) => (i.id === id ? { ...i, ...change } : i)),
    );
  }
  async function add(files: File[]) {
    setError("");
    if (items.length + files.length > most)
      return setError("Attach up to " + most + " files at a time.");
    for (const file of files) {
      const id = ids.current++,
        kind = kindOf(file.name, file.type);
      setWorking(file.name);
      setItems((list) => [
        ...list,
        {
          id,
          file,
          kind,
          name: file.name,
          segments: [],
          cloud: false,
          error: "",
        },
      ]);
      patch(id, await read(file, kind, available));
    }
    setWorking("");
  }
  const waiting = items.filter((i) => i.cloud && !i.segments.length);
  async function send() {
    for (const item of waiting) {
      setWorking(item.name);
      patch(item.id, { ...(await transcribe(item)), attempted: true });
    }
    setWorking("");
  }
  async function record() {
    if (
      !(await ask("Does everyone agree to being recorded?", {
        body: "The recording stays in this tab unless you choose to send it to Google for transcription.",
        yes: "Start recording",
      }))
    )
      return;
    setError("");
    let stream: MediaStream | undefined;
    try {
      setWorking("Waiting for microphone access");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!modal.current?.open) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream);
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      const timer = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, videoLimitSeconds * 1000);
      r.onstop = () => {
        clearTimeout(timer);
        r.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        // Firefox has already cleared r.mimeType here, so use the audio's own type.
        add([new File(chunks, "Voice note", { type: chunks[0]?.type })]);
      };
      r.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setError(
        "Microphone unavailable. Check permission or upload a recording.",
      );
    } finally {
      setWorking("");
    }
  }
  const parts = items
    .map(({ name, kind, segments }) => ({
      name,
      kind,
      segments: segments.filter((s) => s.text.trim()),
    }))
    .filter((p) => p.segments.length);
  const length = (used && used + 1) + join(parts).length;
  const unread = items.some(
    (i) => !i.segments.length || i.segments.some((s) => !s.text.trim()),
  );
  const unclear = items.some((item) =>
    item.segments.some(({ text }) => unclearMarker.test(text)),
  );
  function close() {
    modal.current?.close();
    setItems([]);
    setError("");
    setOpen(false);
  }
  return (
    <>
      <button
        className="btn ghost"
        onClick={() => {
          setOpen(true);
          modal.current?.showModal();
        }}
      >
        <Paperclip />
        {compact
          ? "Attach"
          : available
            ? "Attach audio, image, video or document"
            : "Attach document"}
      </button>
      {available && !open && (
        <button
          className="btn ghost"
          disabled={locked}
          onClick={() => {
            setOpen(true);
            modal.current?.showModal();
            void record();
          }}
        >
          <Mic />
          {compact ? "Record" : "Record voice note"}
        </button>
      )}
      <dialog
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          if (!locked) close();
        }}
        className="import"
        aria-label="Add attachments"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!locked && e.dataTransfer.files.length)
            add([...e.dataTransfer.files]);
        }}
      >
        {open && (
          <>
            <button
              className="btn ghost icon close"
              aria-label="Close"
              disabled={locked}
              onClick={close}
            >
              <X />
            </button>
            <h2>Add attachments</h2>
            <p>
              {available
                ? "Attach voice notes, screenshots, videos and documents, up to " +
                  most +
                  ` files of ${fileLimit("")} MB each. MP4 clips can be up to ${videoLimitSeconds / 60} minutes and ${fileLimit("video/mp4")} MB.`
                : "Attach up to " +
                  most +
                  ` documents of ${fileLimit("")} MB each. Audio, images and video need a Gemini key on the server.`}{" "}
              Word, text and text-layer PDF files are read in your browser.
            </p>
            <div className="drop-note">
              Drop files here{" "}
              <small>
                {accept(available).replaceAll(",", " · ")} · Text up to 50 KB ·
                PDF up to 30 pages
              </small>
            </div>
            <div className="tools">
              <label className="pick">
                <Paperclip />
                Choose files
                <input
                  type="file"
                  multiple
                  disabled={locked}
                  accept={accept(available)}
                  onChange={(e) => {
                    const files = [...(e.currentTarget.files ?? [])];
                    e.currentTarget.value = "";
                    if (files.length) add(files);
                  }}
                />
              </label>
              {available && (
                <button
                  disabled={!!working || items.length >= most}
                  onClick={() =>
                    recording ? recorder.current?.stop() : record()
                  }
                >
                  {recording ? (
                    <>
                      <Square />
                      Stop recording · {elapsed}s / {videoLimitSeconds}s
                    </>
                  ) : (
                    <>
                      <Mic />
                      Record up to {videoLimitSeconds / 60} minutes
                    </>
                  )}
                </button>
              )}
            </div>
            {error && (
              <p role="alert" className="note warn">
                {error}
              </p>
            )}
            {items.map((item) => (
              <Attachment
                key={item.id}
                item={item}
                locked={locked}
                onChange={(segments) => patch(item.id, { segments })}
                onRemove={() =>
                  setItems((list) => list.filter((i) => i.id !== item.id))
                }
              />
            ))}
            {working && (
              <p className="mode" role="status">
                <Loader2 className="spin" />
                {items.some((i) => i.name === working && i.cloud)
                  ? "Transcribing"
                  : "Reading"}{" "}
                {working}…
              </p>
            )}
            {waiting.length > 0 && (
              <>
                <p>
                  Transcription sends {waiting.map((i) => i.name).join(", ")} to
                  Google Gemini. Only share material you have permission to
                  process. Obtain consent before recording others.
                </p>
                <button
                  className="btn primary"
                  disabled={locked}
                  onClick={send}
                >
                  {waiting.some((i) => i.attempted) ? "Retry sending" : "Send"}{" "}
                  {waiting.length > 1 ? waiting.length + " files " : ""}to
                  Gemini for transcription
                </button>
              </>
            )}
            {parts.length > 0 && (
              <>
                <p>
                  Compare the text with each source. Select a line to correct
                  it. Approximate locations come from the extractor. The text is
                  added below anything already written.
                </p>
                <small className={length > requestLimit ? "red" : ""}>
                  {length.toLocaleString()} / {requestLimit.toLocaleString()} in
                  total.
                  {unread
                    ? " Complete blank segments, transcribe or remove remaining files."
                    : unclear
                      ? " Resolve any [unclear] markers in the reviewed text first."
                      : ""}
                </small>
                <button
                  className="btn primary"
                  disabled={
                    locked || unread || length > requestLimit || unclear
                  }
                  onClick={() => {
                    onUse(parts);
                    close();
                  }}
                >
                  I reviewed this text · Add it
                </button>
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
