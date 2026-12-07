import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { isFileName } from "@/lib/store/files";

/**
 * 포스터 상품: 일정표 · 요금표 없이 **이미지 한 장 + 상담 문의**만으로 고객 사이트에 올리는 상품(사이트관리 › 포스터 상품, `cms-sgl-posters`).
 * 고객 화면에는 상태가 ‘공개’이고 이미지가 있는 것만, 여기서 만든 `PublicPoster` 로만 넘긴다(관리자 메모 같은 칸을 더해도 고객 화면으로 새지 않게).
 * 원가표와 이어지지 않는다 — 금액 · 출발일은 포스터 그림과 상담으로 안내하고, 이 화면에서 예약 · 결제하지 않는다.
 */
export interface PublicPoster { id: string; title: string; region: string; period: string; summary: string; imageName: string; image: string; alt: string }
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const posterImageSrc = (name: string) => `/api/public/sgl/poster-image/${name}`;
export const posterHref = (id: string) => `/sgl/poster/${encodeURIComponent(id)}`;

export async function listPosters(): Promise<PublicPoster[]> {
  const c = collectionById("sgl-posters");
  if (!c) return [];
  const items = await listItems(c);
  return items.filter((x) => x.status === "publish" && isFileName(x.image) && s(x.title)).map((x) => {
    const imageName = x.image as string, title = s(x.title);
    return { id: String(x.id), title, region: s(x.region), period: s(x.period), summary: s(x.summary), imageName, image: posterImageSrc(imageName), alt: s(x.image_alt) || `${title} 포스터` };
  });
}
export const findPoster = async (id: string) => (await listPosters()).find((p) => p.id === id) ?? null;
