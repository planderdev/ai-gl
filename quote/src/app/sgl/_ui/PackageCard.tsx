"use client";
import Link from "next/link";
import { useRef } from "react";
import { CARD_PHOTO_W, dateShort, sized, won, type PublicPackage } from "@/lib/sgl/config";
import { useFlight } from "./Chrome";
import { Icon } from "./icons";
import { useWish } from "./wish";

export interface CardPick { sheetId?: string; date?: string; price?: number | null; pax?: number }

/**
 * 상품 카드. 누르면 사진이 상세 화면의 큰 사진 자리로 날아간다.
 * cover(홈): 세로로 긴 사진 위에 이름 · 요금을 얹는다 / list(흰 화면의 목록): 가로 사진 아래에 글을 둔다.
 */
export default function PackageCard({ pkg, pick, look = "cover" }: { pkg: PublicPackage; pick?: CardPick; look?: "cover" | "list" }) {
  const photo = useRef<HTMLDivElement>(null);
  const [liked, toggle] = useWish(pkg.id);
  const { start } = useFlight();

  const q = new URLSearchParams();
  if (pick?.sheetId) q.set("sheet", pick.sheetId);
  if (pick?.date) q.set("date", pick.date);
  if (pick?.pax) q.set("pax", String(pick.pax));
  const href = `/sgl/p/${encodeURIComponent(pkg.id)}${q.size ? `?${q}` : ""}`;
  const price = pick?.date ? pick.price ?? null : pkg.minPrice;
  const sheet = pkg.sheets.find((s) => s.id === pick?.sheetId);
  const tags = sheet ? [sheet.label] : [...new Set(pkg.sheets.map((s) => `${s.nights}박 ${s.holes}홀`))].slice(0, 2);

  return (
    <article className={`sgl-card sgl-card--${look}`}>
      <div ref={photo} className="sgl-card__photo"><i style={{ backgroundImage: `url("${sized(pkg.image, CARD_PHOTO_W)}")` }} /></div>
      <Link href={href} className="sgl-card__link" aria-label={`${pkg.title} 자세히 보기`}
        onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !photo.current) return; e.preventDefault(); start(photo.current, pkg.image, href); }} />
      <p className="sgl-card__tags">
        {pick?.date && <span className="is-date">{dateShort(pick.date)} 출발</span>}
        {tags.map((t) => <span key={t}>{t}</span>)}
        <span>{pkg.saleTypes.includes("air") ? "항공 포함" : "현지 합류"}</span>
      </p>
      <button type="button" className={`sgl-heart ${liked ? "is-on" : ""}`} aria-pressed={liked} aria-label={`${pkg.title} ${liked ? "찜 해제" : "찜하기"}`} onClick={toggle}><Icon name="heart" size={24} stroke={1.6} /></button>
      <div className="sgl-card__body">
        <h3 className="sgl-card__name">{pkg.title}</h3>
        <p className="sgl-card__meta">{pkg.country}, {pkg.region}{pkg.airline ? ` · ${pkg.airline}` : ""}</p>
        <p className="sgl-card__price">{price != null ? <>{won(price)}{pick?.date ? "" : "~"} <small>1인</small></> : "가격 문의"}</p>
      </div>
    </article>
  );
}
