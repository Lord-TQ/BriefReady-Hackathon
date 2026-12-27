import React, { useState, useEffect, useRef } from "react";
import { Paperclip, Mic, Square, X, Loader2 } from "lucide-react";
type Segment = { location: number; text: string };
export type Origin = { name: string; segments: Segment[]; kind: string };
export function label(kind: string, n: number) {
  if (kind.startsWith("audio"))
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  return kind === "application/pdf"
    ? "Page " + n
    : kind.startsWith("image")
      ? "Image · ~" + n + "% from top"
      : "Text";
}
async function pdfText(file: File) {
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
      if (!text) return [];
      segments.push({ location: i, text });
    }
    return segments;
  } finally {
    await task.destroy();
  }
}
export function Importer({
  available,
  onUse,
}: {
  available: boolean;
  onUse: (origin: Origin) => void;
}) {
  const [open, setOpen] = useState(false),
    [file, setFile] = useState<File>(),
    [error, setError] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]),
    [working, setWorking] = useState(false);
  const [media, setMedia] = useState(""),
    [recording, setRecording] = useState(false),
    [cloud, setCloud] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    audio = useRef<HTMLAudioElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const kind =
    file?.type.split(";")[0].replace("audio/x-wav", "audio/wav") || "";
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setMedia(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  function clear() {
    setSegments([]);
    setFile(undefined);
    setError("");
    setCloud(false);
    setMedia("");
  }
  async function select(f: File) {
    clear();
    if (f.size > 8 * 1024 * 1024 || !f.size)
      return setError("Choose a non-empty file up to 8 MB.");
    setFile(f);
    setWorking(true);
    try {
      if (/\.(md|txt)$/i.test(f.name)) {
        if (f.size > 50000) throw Error("Choose a shorter text file.");
        setSegments([{ location: 0, text: await f.text() }]);
      } else if (f.type === "application/pdf") {
        if ((await f.slice(0, 5).text()) !== "%PDF-")
          throw Error("Invalid PDF header.");
        const s = await pdfText(f);
        if (!s.length) {
          setError(
            "One or more pages lack a text layer. Scan the whole document with Gemini or choose a text PDF.",
          );
          setCloud(true);
        } else setSegments(s);
      } else setCloud(true);
    } catch {
      setError(
        "Cannot read this file. Check its format, size or PDF password.",
      );
    } finally {
      setWorking(false);
    }
  }
  async function send() {
    if (!file) return;
    setWorking(true);
    setError("");
    try {
      const r = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": kind, "X-Upload-Consent": "yes" },
        body: file,
      });
      if (!r.ok) throw Error();
      setSegments(await r.json());
    } catch {
      setError(
        "Could not transcribe. Check the file, service quota and format.",
      );
    } finally {
      setWorking(false);
    }
  }
  async function record() {
    clear();
    setWorking(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      const timer = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 60000);
      r.onstop = () => {
        clearTimeout(timer);
        r.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        select(
          new File(chunks, "Voice note", { type: r.mimeType.split(";")[0] }),
        );
      };
      r.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setError(
        "Microphone unavailable. Check permission or upload a recording.",
      );
    } finally {
      setWorking(false);
    }
  }
  const length = segments.map((s) => s.text).join("\n").length;
  function close() {
    modal.current?.close();
    clear();
    setOpen(false);
  }
  return (
    <>
      <button
        className="quiet"
        onClick={() => {
          setOpen(true);
          modal.current?.showModal();
        }}
      >
        <Paperclip />
        Import file{available ? " or voice" : ""}
      </button>
      <dialog
        ref={modal}
        onCancel={(e) => {
          e.preventDefault();
          if (!working && !recording) close();
        }}
        className="import"
      >
        {open && (
          <>
            <button
              className="close"
              aria-label="Close"
              disabled={working || recording}
              onClick={close}
            >
              <X />
            </button>
            <h2>Import a request</h2>
            <p>
              Choose one text file or PDF
              {available ? ", screenshot or audio recording" : ""} up to 8 MB.
              Text PDFs are read locally.
            </p>
            <div className="tools">
              <input
                aria-label="Choose file"
                type="file"
                disabled={working || recording}
                accept={
                  ".txt,.md,.pdf" +
                  (available
                    ? ",.png,.jpg,.jpeg,.mp3,.m4a,.wav,.ogg,.webm"
                    : "")
                }
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (f) select(f);
                }}
              />
              {available && (
                <button
                  disabled={working}
                  onClick={() =>
                    recording ? recorder.current?.stop() : record()
                  }
                >
                  {recording ? (
                    <>
                      <Square />
                      Stop recording
                    </>
                  ) : (
                    <>
                      <Mic />
                      Record up to 60s
                    </>
                  )}
                </button>
              )}
            </div>
            {file && <p>{file.name}</p>}
            {kind.startsWith("image") && media && (
              <img src={media} alt="Uploaded request" />
            )}
            {kind.startsWith("audio") && media && (
              <audio ref={audio} controls src={media} />
            )}
            {working && (
              <p className="mode">
                <Loader2 className="spin" />
                Reading file…
              </p>
            )}
            {error && <p className="warn">{error}</p>}
            {cloud && available && !segments.length && (
              <>
                <p>
                  Transcription sends this file to Google Gemini. Only share
                  material you have permission to process. Obtain consent before
                  recording others.
                </p>
                <button className="primary" disabled={working} onClick={send}>
                  Send to Gemini for transcription
                </button>
              </>
            )}
            {segments.length > 0 && (
              <>
                <p>
                  Compare the text with the source. Correct any mistakes.
                  Approximate locations come from the extractor. The reviewed
                  text replaces your current request.
                </p>
                {segments.map((s, i) => (
                  <div key={i}>
                    <button
                      className="ref"
                      onClick={() => {
                        if (audio.current) {
                          audio.current.currentTime = s.location;
                          audio.current.play();
                        }
                      }}
                    >
                      {label(kind, s.location)}
                    </button>
                    <textarea
                      aria-label={"Review segment " + (i + 1)}
                      value={s.text}
                      onChange={(e) =>
                        setSegments(
                          segments.map((x, j) =>
                            j === i ? { ...x, text: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
                <small>
                  {length} / 12,000 · Resolve any [unclear] markers first.
                </small>
                <button
                  className="primary"
                  disabled={
                    length > 12000 ||
                    !length ||
                    segments.some((s) => /\[unclear\]/i.test(s.text))
                  }
                  onClick={() => {
                    onUse({ name: file!.name, kind, segments });
                    close();
                  }}
                >
                  I reviewed this text · Use request
                </button>
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
