const roles =
  "client|customer|designer|developer|dev|engineer|agency|freelancer|vendor|consultant|project manager|product owner|pm|stakeholder|unknown speaker|speaker\\s+(?:\\d+|[a-z])|me|you";
// "Client (English):" is still the client.
const note = "(?:[^\\S\\r\\n]*\\([^)\\r\\n]{1,40}\\))?";
export const speakerPrefix = new RegExp(
  "^(" + roles + ")" + note + ":\\s*",
  "i",
);
export const speakerLines = new RegExp(
  "^(" + roles + ")" + note + ":[^\\S\\r\\n]*",
  "gim",
);
export const isClientSpeaker = (name: string) =>
  /^(client|customer|me)$/i.test(name);

export function statedSpeaker(source: string, offset: number) {
  const lineStart = source.lastIndexOf("\n", offset - 1) + 1;
  return source.slice(lineStart).match(speakerPrefix)?.[1];
}

// "[Client Email]: '…'", "Input 2: Vendor Note - '…'" and "Requirement: …" say
// where the words come from. They are not part of the request itself.
const heading =
  /^((?:\[[^\]\r\n]{0,20}\d{1,2}:\d{2}[^\]\r\n]{0,20}\]|\(?\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]m)?\)?)[^\S\r\n]*(?:[-–—][^\S\r\n]*)?)?(\[[^\]\r\n]{2,60}\]|\p{L}(?:[^:'"“”‘’()[\].,;!?\r\n]|(?<=\p{L})['’](?=s\s)){0,60}?(?:[^\S\r\n]*\([^)\r\n]{1,40}\))?)[^\S\r\n]*(?::|[^\S\r\n][-–—](?=[^\S\r\n]*['"“‘]))[^\S\r\n]*(['"“‘](?=\S))?/iu;
const paper =
  /\b(?:requirements?|spec(?:ification)?s?|constraints?|e-?mails?|transcripts?|requests?|needs?|goals?|objectives?|messages?|polic(?:y|ies)|in scope|stor(?:y|ies)|inputs?|evidence|sources?|contracts?|sow|documents?|docs?|excerpts?|notes?|briefs?|descriptions?|summary|statements?|criteri(?:a|on)|rules?|tickets?)\b/i;
const plainPaper =
  /^(?:[\p{L}-]+ ){0,2}(?:requirements?|constraints?|requests?|needs?|inputs?|evidence|sources?|stor(?:y|ies))(?: [\p{L}]*\d[\p{L}\d-]*)?$|^(?:FR|NFR|BR|REQ|R|US|AC)-?\d+(?:\.\d+)*$/iu;
const theClient = /\b(?:client|customer)\b/i;
const colleague =
  /\b(?:dev(?:eloper)?s?|engineer(?:ing)?|pm|manager|owner|designer|vendor|supplier|consultant|agency|freelancer|c[tfiep]o|lead|architect|analyst|qa|users?|speaker|participant|stakeholder|agent|support|competitor)\b/i;
const closing: Record<string, RegExp> = {
  "'": /['’](?![\p{L}\p{N}])/u,
  "‘": /’(?![\p{L}\p{N}])/u,
  '"': /["”]/u,
  "“": /”/u,
};
// Where a quotation that takes up the rest of a statement stops. Quoted names
// inside it, as in "the 'Clan' system", do not end it.
export function quotedUntil(text: string) {
  const line = text.split("\n", 1)[0];
  const close = closing[line[0]];
  if (!close) return;
  const marks = [...line.slice(1).matchAll(new RegExp(close, "gu"))];
  if (!marks.length) return line.length;
  const last = marks.find((m) =>
    /^\s*(?:$|[.,;)\]}(→]|[-–—]|\p{Lu}|\[)/u.test(line.slice(m.index + 2)),
  );
  return last && last.index + 1;
}
export type Attribution = {
  // How much text the label takes, with the quotation mark that follows it.
  length: number;
  // Someone other than the client is speaking, so nothing here is agreed.
  other: boolean;
  // "Requirement 3: …" and "FR-02: …" state that what follows is required.
  required: boolean;
  // Where the quoted words stop, counted from the start of the text.
  end?: number;
};
export function attribution(text: string): Attribution | undefined {
  const match = text.match(heading);
  if (!match) return;
  const name = match[2].replace(/^\[|\]$/g, "").trim();
  const quote = match[3];
  // "[10:02] Priya: we need…" comes from a chat export, with no quotation marks.
  const chat =
    !!match[1] &&
    !/\b(?:budget|deadline|timeline|launch|scope|features?|notes?|updates?|agenda)\b/i.test(
      name,
    );
  if (!quote && !chat && !(match[2][0] !== "[" && plainPaper.test(name)))
    return;
  if (/^(?:i|we|you|it|this|please|the|a|an)\b/i.test(name)) return;
  const client = theClient.test(name) || isClientSpeaker(name);
  const story = /\buser stor(?:y|ies)\b/i.test(name);
  const document = paper.test(name) || plainPaper.test(name);
  const known = client || story || colleague.test(name) || document;
  // "Priya: '…'" names a person. "Add a button: 'Save'" does not.
  if (
    !known &&
    match[2][0] !== "[" &&
    !/^\p{Lu}[\p{L}._'-]*(?: \p{Lu}[\p{L}._'-]*){0,2}$/u.test(name)
  )
    return;
  const { length } = match[0];
  const stop = quote
    ? quotedUntil(text.slice(length - 1))
    : chat
      ? text.slice(length).split("\n", 1)[0].length + 1
      : undefined;
  return {
    length: quote && stop === undefined ? length - 1 : length,
    other: !client && !story && (colleague.test(name) || !document),
    required: /^(?:requirement[ #]*\d+|(?:FR|NFR|BR|REQ)-?\d[\d.]*)$/i.test(
      name,
    ),
    ...(stop === undefined ? {} : { end: length - 1 + stop }),
  };
}
