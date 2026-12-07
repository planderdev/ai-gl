import { randomUUID } from "node:crypto";
import { fail, handle, json } from "@/lib/api";
import { IMAGE_MAX_BYTES, putFile, sniffImage } from "@/lib/store/files";

/**
 * 관리자 화면의 이미지 올리기(포스터 상품의 ‘포스터 이미지’ 칸). 요청 본문 = 파일 바이트 그대로.
 * 로그인한 계정만 닿는다(proxy). PNG · JPG · WEBP 한 장, 4MB 이하 — 종류는 보낸 Content-Type 이 아니라 내용으로 본다(SVG · 문서는 거절).
 * 응답의 `name` 을 그 칸에 저장한다. 파일 이름은 서버가 만든다.
 */
export const POST = handle(async (req: Request) => {
  if (Number(req.headers.get("content-length") ?? 0) > IMAGE_MAX_BYTES) return fail("이미지는 4MB 이하만 올릴 수 있습니다", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) return fail("파일이 비어 있습니다", 400);
  if (bytes.length > IMAGE_MAX_BYTES) return fail("이미지는 4MB 이하만 올릴 수 있습니다", 413);
  const ext = sniffImage(bytes);
  if (!ext) return fail("PNG · JPG · WEBP 이미지만 올릴 수 있습니다", 415);
  const name = `ps_${randomUUID().replace(/-/g, "").slice(0, 20)}.${ext}`;
  await putFile(name, bytes);
  return json({ name }, { status: 201 });
});
