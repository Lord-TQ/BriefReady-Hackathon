import { useEffect, useState, useRef } from "react";
import {
  publicRepo,
  explain,
  historyFor,
  readScan,
  saveProject,
  submitScan,
  type Snapshot,
  type Saved,
} from "./projectApi";
import type { CodebaseContext } from "./understand/codeContract";
export function useScanner(
  name: string,
  state: Snapshot,
  saved: Saved | undefined,
  onSaved: (s: Saved) => void,
) {
  const [file, pick] = useState<File>(),
    [url, type] = useState(""),
    [scanNumber, setScanNumber] = useState<number>(),
    [scan, show] = useState<CodebaseContext>(),
    [busy, phase] = useState(""),
    [error, fail] = useState(""),
    [notice, notify] = useState(""),
    [history, list] = useState<Awaited<ReturnType<typeof historyFor>>>([]);
  const pending = useRef<AbortController | null>(null),
    generation = useRef(0);
  const repo = publicRepo(url);
  const invalid = file
    ? !/\.zip$/i.test(file.name) || file.size === 0 || file.size > 16777216
      ? "Choose a nonempty ZIP up to 16 MiB."
      : ""
    : url && !repo
      ? "Enter a public https://github.com/owner/repository URL without credentials or query parameters."
      : "";
  const ready = !!(file || repo) && !invalid && !!name.trim();
  async function load(id: string, n?: number) {
    const ticket = ++generation.current;
    phase("Loading saved scans…");
    show(undefined);
    setScanNumber(undefined);
    fail("");
    notify("");
    try {
      const items = await historyFor(id);
      if (ticket !== generation.current) return;
      list(items);
      const number = n ?? items[0]?.number;
      const result = number ? await readScan(id, number) : undefined;
      if (ticket === generation.current) {
        show(result);
        setScanNumber(number);
        notify(result ? "Saved scan " + number : "No saved scans yet.");
      }
    } catch (e) {
      if (ticket === generation.current) fail(explain(e));
    } finally {
      if (ticket === generation.current) phase("");
    }
  }
  useEffect(() => {
    if (saved) void load(saved.id);
    return () => {
      generation.current++;
      pending.current?.abort();
    };
  }, []);
  async function start(consent = false) {
    if (busy || !ready || pending.current) return;
    const input = file ?? repo;
    const controller = new AbortController();
    pending.current = controller;
    generation.current++;
    phase("Saving project…");
    fail("");
    notify("");
    show(undefined);
    setScanNumber(undefined);
    try {
      const project = await saveProject(name, state, saved);
      onSaved(project);
      phase(
        file
          ? "Uploading ZIP and inspecting source…"
          : "Downloading public repository and inspecting source…",
      );
      const { context, number } = await submitScan(
        project.id,
        input,
        controller.signal,
        consent,
      );
      show(context);
      setScanNumber(number);
      notify(
        "Scan complete · Saved on server" + (file ? " · " + file.name : ""),
      );
      list(await historyFor(project.id));
    } catch (e) {
      fail(explain(e));
    } finally {
      pending.current = null;
      phase("");
    }
  }
  return {
    file,
    url,
    scan,
    scanNumber,
    busy,
    error,
    notice,
    history,
    ready,
    invalid,
    start,
    load,
    cancel: () => pending.current?.abort(),
    setFile: (value?: File) => {
      pick(value);
      type("");
      fail("");
      notify("");
    },
    setUrl: (value: string) => {
      type(value);
      pick(undefined);
      fail("");
      notify("");
    },
  };
}
export type Scanner = ReturnType<typeof useScanner>;
