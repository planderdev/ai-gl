import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * 고유식별정보(여권번호 · 여권 사본)를 저장하기 전에 잠그는 금고(서버 전용).
 * - 열쇠는 환경 변수 `PASSPORT_KEY`(32자 이상) 하나다. 저장소(Blob) · 설정 · 응답 · 로그 어디에도 적지 않는다.
 *   열쇠를 넣기 전에는 닫혀 있다(`vaultReady()` = false) — 여권 정보를 받지도 보여 주지도 않는다.
 * - AES-256-GCM. 잠근 값 = 판(1바이트) + IV(12) + 인증 태그(16) + 암호문. `aad` 에 ‘어느 문의의 어느 일행 것인가’를 넣어, 잠긴 값을 다른 사람 자리에 옮겨 붙이면 열리지 않게 한다.
 * - **열쇠를 잃거나 바꾸면 그 전에 저장한 값은 열 수 없다.** 바꾸려면 먼저 저장된 여권 정보를 지운다.
 */
const KEY_MIN = 32;
const VERSION = 1;
const raw = () => (process.env.PASSPORT_KEY ?? "").trim();
/** 금고를 쓸 수 있는가(열쇠가 들어 있는가) */
export const vaultReady = () => raw().length >= KEY_MIN;
export const VAULT_CLOSED_MESSAGE = "여권 정보 저장이 아직 열려 있지 않습니다. 환경 변수 PASSPORT_KEY(32자 이상)를 넣은 뒤에 쓸 수 있습니다.";
export class VaultError extends Error {}

let cached: { src: string; key: Buffer } | null = null;
function key(): Buffer {
  const src = raw();
  if (src.length < KEY_MIN) throw new VaultError(VAULT_CLOSED_MESSAGE);
  if (cached?.src !== src) cached = { src, key: Buffer.from(hkdfSync("sha256", src, "ai-gl/passport", "aes-256-gcm/v1", 32)) };
  return cached.key;
}

export function sealBytes(plain: Uint8Array, aad: string): Uint8Array {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(Buffer.from(aad, "utf8"));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, c.getAuthTag(), body]));
}
/** 열쇠가 다르거나 값이 바뀌었거나 다른 자리의 값이면 던진다 */
export function openBytes(sealed: Uint8Array, aad: string): Uint8Array {
  const b = Buffer.from(sealed);
  if (b.length < 1 + 12 + 16 || b[0] !== VERSION) throw new VaultError("잠긴 값을 읽지 못했습니다");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(1, 13));
  d.setAAD(Buffer.from(aad, "utf8"));
  d.setAuthTag(b.subarray(13, 29));
  try { return new Uint8Array(Buffer.concat([d.update(b.subarray(29)), d.final()])); }
  catch { throw new VaultError("잠긴 값을 열지 못했습니다. 저장할 때와 열쇠(PASSPORT_KEY)가 다른지 확인하세요."); }
}
export const sealText = (text: string, aad: string) => Buffer.from(sealBytes(Buffer.from(text, "utf8"), aad)).toString("base64");
export const openText = (sealed: string, aad: string) => Buffer.from(openBytes(Buffer.from(sealed, "base64"), aad)).toString("utf8");
