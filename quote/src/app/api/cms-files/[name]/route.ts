import { decodeId, fail, handle } from "@/lib/api";
import { getFile, imageResponse, isFileName } from "@/lib/store/files";

/** 관리자 화면의 미리 보기(로그인한 계정만 — proxy). 공개 전 포스터의 이미지도 여기로 본다 */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/cms-files/[name]">) => {
  const name = decodeId((await ctx.params).name);
  const bytes = isFileName(name) ? await getFile(name) : null;
  return bytes ? imageResponse(name, bytes, "private, max-age=3600") : fail("not_found", 404);
});
