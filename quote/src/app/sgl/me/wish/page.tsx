import type { Metadata } from "next";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { loadCatalog } from "@/lib/sgl/catalog";
import { MeShell, requireMember } from "../../_ui/MeShell";
import { WishBoard } from "../../_ui/My";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "찜 · 최근 본 상품", robots: { index: false } };

/** 찜한 상품 · 최근 본 상품. 목록은 브라우저에 있어(회원 기록에 올리지 않는다) 공개 상품 목록(`Public*`)을 내려 주고 화면이 고른다 */
export default async function MyWishPage() {
  const ctx = await requireMember(MEMBER_PATHS.wish);
  if (!ctx) return null;
  const { packages } = await loadCatalog();
  return <MeShell me={ctx.me} active="wish"><WishBoard packages={packages} /></MeShell>;
}
