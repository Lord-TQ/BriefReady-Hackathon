const roles =
  "client|customer|designer|developer|agency|freelancer|project manager|stakeholder|unknown speaker|speaker\\s+\\d+|me|you";
export const speakerPrefix = new RegExp("^(" + roles + "):\\s*", "i");
export const speakerLines = new RegExp("^(" + roles + "):[^\\S\\r\\n]*", "gim");
export const isClientSpeaker = (name: string) =>
  /^(client|customer|me)$/i.test(name);

export function statedSpeaker(source: string, offset: number) {
  const lineStart = source.lastIndexOf("\n", offset - 1) + 1;
  return source.slice(lineStart).match(speakerPrefix)?.[1];
}
