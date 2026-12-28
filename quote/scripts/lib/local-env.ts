import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** `quote/` 폴더(이 파일은 quote/scripts/lib/ 에 있다) */
export const quoteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** 이 폴더의 quote/, 없으면(워크트리) 저장소 본 폴더의 quote/ 에서 파일을 찾는다 */
export function findLocal(name: string): string | null {
  const dirs = [quoteDir];
  try {
    const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: quoteDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    dirs.push(path.join(path.dirname(common), "quote"));
  } catch { /* git 저장소가 아니면 이 폴더만 본다 */ }
  for (const d of dirs) { const f = path.join(d, name); if (existsSync(f)) return f; }
  return null;
}
/** env 파일에서 이름 하나만 꺼낸다(그 파일의 다른 값은 읽어 들이지 않는다). 값은 찍지 않는다 */
export function pickEnv(file: string | null, key: string): string | null {
  if (!file) return null;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.startsWith(`${key}=`)) continue;
    const v = line.slice(key.length + 1).trim();
    return /^".*"$/.test(v) || /^'.*'$/.test(v) ? v.slice(1, -1) : v;
  }
  return null;
}
export const STORE_URL_FILE = ".env.store.local";
/** 접속 주소를 환경 변수에 올린다(이미 있으면 그대로). 없으면 false */
export function loadStoreUrl(): boolean {
  process.env.STORE_DATABASE_URL ||= pickEnv(findLocal(STORE_URL_FILE), "STORE_DATABASE_URL") ?? "";
  return !!process.env.STORE_DATABASE_URL;
}
/** Blob 토큰을 환경 변수에 올린다(이미 있으면 그대로). 없으면 false */
export function loadBlobToken(): boolean {
  process.env.BLOB_READ_WRITE_TOKEN ||= pickEnv(findLocal(".env.vercel.local"), "BLOB_READ_WRITE_TOKEN") ?? "";
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

/**
 * 대시보드에서 복사한 접속 주소를 읽는다. 비밀번호 자리가 비었거나 `[YOUR-PASSWORD]` 같은 자리 표시면 `needsPassword`.
 * 형식이 틀리면 이유(문장)를 던진다. 주소 · 비밀번호는 어디에도 찍지 않는다.
 */
export function readStoreUrl(raw: string): { url: URL; needsPassword: boolean } {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error("주소의 형식이 올바르지 않습니다(postgresql://… 로 시작합니다)."); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("postgresql:// 로 시작하는 주소가 아닙니다.");
  if (!url.hostname || !url.username) throw new Error("주소에 사용자 이름이나 호스트가 없습니다. 대시보드의 주소를 처음부터 끝까지 복사합니다.");
  let pw = url.password;
  try { pw = decodeURIComponent(pw); } catch { /* 그대로 둔다 */ }
  return { url, needsPassword: !pw || /^\[.*\]$/.test(pw) };
}
/** 비밀번호를 주소에 끼워 넣는다 — 특수 문자는 주소에서 깨지지 않게 바꿔 적는다(%XX) */
export function withStorePassword(url: URL, password: string): string {
  const next = new URL(url.href);
  next.password = encodeURIComponent(password);
  return next.href;
}
