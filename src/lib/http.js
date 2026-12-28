const TIMEOUT_MS = 15_000;

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status} from ${url}`);
    this.status = status;
  }
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new HttpError(response.status, url);
  return response;
}

export async function fetchJson(url) {
  return (await get(url)).json();
}

export async function fetchText(url) {
  return (await get(url)).text();
}

const SIGNATURES = [
  [0xff, 0xd8, 0xff], // JPEG
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0x47, 0x49, 0x46, 0x38], // GIF
];

export function isImage(buffer) {
  return SIGNATURES.some((bytes) => bytes.every((byte, i) => buffer[i] === byte));
}

// The sources sometimes answer 200 with an HTML error page, so check the content too.
export async function fetchImage(url) {
  const buffer = Buffer.from(await (await get(url)).arrayBuffer());
  if (!isImage(buffer)) throw new Error(`Not an image: ${url}`);
  return buffer;
}
