import { promises as fs } from "node:fs";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import { isBlobEnabled } from "./collection";
import { resolveDataDir } from "./data-dir";

/**
 * 이미지 파일 저장(JSON 이 아닌 바이트). 운영은 Vercel Blob(비공개)의 `<PREFIX>/files/`, 로컬은 `DATA_DIR/files/`.
 * 파일 이름은 서버가 만든 것만 받는다(`isFileName`) — 요청 값으로 경로를 만들지 않는다. 종류는 확장자가 아니라 내용(앞머리 바이트)으로 정한다.
 * 한 번 올린 파일은 덮어쓰지 않는다(이름이 매번 다르다). 쓰지 않게 된 파일을 지우는 기능은 없다.
 */
const PREFIX = process.env.BLOB_PREFIX ?? "ai-gl";
const NAME = /^[a-z0-9][a-z0-9_]{3,40}\.(png|jpg|webp)$/;
const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
export type ImageExt = keyof typeof TYPES;
/** 한 장의 크기 한도. Vercel 함수의 요청 본문 한도(4.5MB)보다 작게 둔다 */
export const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const isFileName = (v: unknown): v is string => typeof v === "string" && NAME.test(v);
export const fileType = (name: string) => TYPES[name.slice(name.lastIndexOf(".") + 1) as ImageExt] ?? "application/octet-stream";

/** 내용으로 본 이미지 종류(PNG · JPG · WEBP). 그 밖(SVG · GIF · 문서 등)은 null */
export function sniffImage(b: Uint8Array): ImageExt | null {
  const at = (i: number, ...sig: number[]) => sig.every((v, k) => b[i + k] === v);
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "jpg";
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}

const blobPath = (name: string) => `${PREFIX}/files/${name}`;
const localPath = (name: string) => path.join(resolveDataDir(), "files", name);

export async function putFile(name: string, bytes: Uint8Array): Promise<void> {
  if (!isFileName(name)) throw new Error("invalid file name");
  if (isBlobEnabled()) { await put(blobPath(name), Buffer.from(bytes), { access: "private", contentType: fileType(name), addRandomSuffix: false, allowOverwrite: false }); return; }
  await fs.mkdir(path.dirname(localPath(name)), { recursive: true });
  await fs.writeFile(localPath(name), bytes, { flag: "wx" });
}
/** 없으면 null */
export async function getFile(name: string): Promise<Uint8Array | null> {
  if (!isFileName(name)) return null;
  if (isBlobEnabled()) {
    const res = await get(blobPath(name), { access: "private" });
    if (!res || res.statusCode !== 200) return null;
    return new Uint8Array(await new Response(res.stream).arrayBuffer());
  }
  return fs.readFile(localPath(name)).then((x) => new Uint8Array(x), () => null);
}
/** 이미지 응답. 내용 종류를 브라우저가 다시 추측하지 않게 한다 */
export const imageResponse = (name: string, bytes: Uint8Array, cache: string) =>
  new Response(Buffer.from(bytes), { headers: { "Content-Type": fileType(name), "Content-Length": String(bytes.length), "Cache-Control": cache, "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" } });

/**
 * 잠근 파일(여권 사본처럼 금고 `secure/vault.ts` 로 잠근 바이트). `<PREFIX>/secure/` · `DATA_DIR/secure/` 에 둔다.
 * 이미지 파일과 달리 **지울 수 있고**(파기), 내용은 잠긴 바이트라 이 모듈은 종류를 보지 않는다. 이름은 서버가 만든 것만 받는다.
 * 공개 경로(`/api/public/…`)에서 이 함수를 부르지 않는다.
 */
const SECRET_NAME = /^[a-z]{2}_[a-z0-9]{16,40}$/;
export const isSecretName = (v: unknown): v is string => typeof v === "string" && SECRET_NAME.test(v);
const secretBlobPath = (name: string) => `${PREFIX}/secure/${name}.bin`;
const secretLocalPath = (name: string) => path.join(resolveDataDir(), "secure", `${name}.bin`);

export async function putSecretFile(name: string, sealed: Uint8Array): Promise<void> {
  if (!isSecretName(name)) throw new Error("invalid file name");
  if (isBlobEnabled()) { await put(secretBlobPath(name), Buffer.from(sealed), { access: "private", contentType: "application/octet-stream", addRandomSuffix: false, allowOverwrite: false }); return; }
  await fs.mkdir(path.dirname(secretLocalPath(name)), { recursive: true });
  await fs.writeFile(secretLocalPath(name), sealed, { flag: "wx", mode: 0o600 });
}
/** 없으면 null */
export async function getSecretFile(name: string): Promise<Uint8Array | null> {
  if (!isSecretName(name)) return null;
  if (isBlobEnabled()) {
    const res = await get(secretBlobPath(name), { access: "private", useCache: false });
    if (!res || res.statusCode !== 200) return null;
    return new Uint8Array(await new Response(res.stream).arrayBuffer());
  }
  return fs.readFile(secretLocalPath(name)).then((x) => new Uint8Array(x), () => null);
}
/** 없는 파일을 지우는 일은 성공으로 본다 */
export async function removeSecretFile(name: string): Promise<void> {
  if (!isSecretName(name)) return;
  if (isBlobEnabled()) { await del(secretBlobPath(name)); return; }
  await fs.rm(secretLocalPath(name), { force: true });
}
