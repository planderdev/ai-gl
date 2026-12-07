import { decodeId, fail, handle } from "@/lib/api";
import { siteAccess } from "@/lib/sgl/access";
import { listPosters } from "@/lib/sgl/posters";
import { getFile, imageResponse, isFileName } from "@/lib/store/files";

/**
 * 고객 사이트의 포스터 이미지. 고객 사이트가 열려 있고(닫혀 있으면 관리자 미리보기만) **공개 상태인 포스터가 쓰는 이미지**일 때만 내보낸다.
 * 이름만 맞는다고 저장소의 다른 파일(숨긴 포스터 · 지운 포스터의 이미지)을 내주지 않는다.
 */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/public/sgl/poster-image/[name]">) => {
  const name = decodeId((await ctx.params).name);
  const access = await siteAccess();
  if (!access.allowed || !isFileName(name) || !(await listPosters()).some((p) => p.imageName === name)) return fail("not_found", 404);
  const bytes = await getFile(name);
  return bytes ? imageResponse(name, bytes, access.preview ? "private, no-store" : "public, max-age=300") : fail("not_found", 404);
});
