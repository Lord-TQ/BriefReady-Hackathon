// Also the longest voice note the app records.
export const videoLimitSeconds = 180;

type Box = { content: number; end: number };

// Read only container headers. No media decoding or external process is required.
function findBox(
  bytes: Buffer,
  type: string,
  start: number,
  end: number,
): Box | undefined {
  for (let index = start; index + 8 <= end;) {
    let size = bytes.readUInt32BE(index);
    let header = 8;
    if (size === 0) size = end - index;
    if (size === 1) {
      if (index + 16 > end) return;
      const extended = bytes.readBigUInt64BE(index + 8);
      if (extended > BigInt(end - index)) return;
      size = Number(extended);
      header = 16;
    }
    if (size < header || index + size > end) return;
    if (bytes.toString("ascii", index + 4, index + 8) === type)
      return { content: index + header, end: index + size };
    index += size;
  }
}

export function mp4Duration(bytes: Buffer) {
  const file = findBox(bytes, "ftyp", 0, bytes.length);
  const movie = findBox(bytes, "moov", 0, bytes.length);
  if (!file || !movie) return;
  const header = findBox(bytes, "mvhd", movie.content, movie.end);
  if (!header || header.content + 20 > header.end) return;
  const version = bytes[header.content];
  if (version !== 0 && version !== 1) return;
  if (version === 1 && header.content + 32 > header.end) return;
  const scale = bytes.readUInt32BE(header.content + (version === 0 ? 12 : 20));
  const duration =
    version === 0
      ? bytes.readUInt32BE(header.content + 16)
      : Number(bytes.readBigUInt64BE(header.content + 24));
  if (scale && duration > 0 && Number.isSafeInteger(duration))
    return duration / scale;
}
