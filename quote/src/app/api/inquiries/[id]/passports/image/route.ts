import { decodeId, fail, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { withPassport } from "@/lib/inquiries/passport-api";
import { putPassportImage, removePassportImage, viewPassportImage } from "@/lib/inquiries/passports";
import { IMAGE_MAX_BYTES, fileType } from "@/lib/store/files";

type Ctx = RouteContext<"/api/inquiries/[id]/passports/image">;
const WHAT = "여권 사본을 다루는 일은";
const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };
/** 주소의 `traveler` = 일행 줄 id(이름 · 번호가 아니다) */
const travelerOf = (req: Request) => (new URL(req.url).searchParams.get("traveler") ?? "").trim().slice(0, 60);

/** 여권 사본 보기. 잠긴 파일을 풀어 그대로 내보낸다 — 캐시하지 않고, 볼 때마다 이력에 남는다 */
export const GET = withPassport(async (req: Request, ctx: Ctx) => {
  const actor = await requireSession(WHAT);
  const traveler = travelerOf(req);
  if (!traveler) return fail("일행을 고르세요", 400);
  const { bytes, ext } = await viewPassportImage(decodeId((await ctx.params).id), traveler, actor);
  return new Response(Buffer.from(bytes), { headers: { "Content-Type": fileType(`x.${ext}`), "Content-Length": String(bytes.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" } });
});
/** 여권 사본 올리기. 요청 본문 = 파일 바이트 그대로(PNG · JPG · WEBP 한 장, 4MB 이하 — 종류는 내용으로 본다). 이미 있으면 바꾼다 */
export const POST = withPassport(async (req: Request, ctx: Ctx) => {
  const actor = await requireSession(WHAT);
  const traveler = travelerOf(req);
  if (!traveler) return fail("일행을 고르세요", 400);
  if (Number(req.headers.get("content-length") ?? 0) > IMAGE_MAX_BYTES) return fail("이미지는 4MB 이하만 올릴 수 있습니다", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  return json(await putPassportImage(decodeId((await ctx.params).id), traveler, bytes, actor), { status: 201, ...NO_STORE });
});
export const DELETE = withPassport(async (req: Request, ctx: Ctx) => {
  const actor = await requireSession(WHAT);
  const traveler = travelerOf(req);
  if (!traveler) return fail("일행을 고르세요", 400);
  return json(await removePassportImage(decodeId((await ctx.params).id), traveler, actor), NO_STORE);
});
