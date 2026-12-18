"use client";
import Link from "next/link";
import { useRef } from "react";
import { CARD_PHOTO_W, dateShort, playText, sized, won, type PublicPackage } from "@/lib/sgl/config";
import { useFlight } from "./Chrome";
import { Emblem, regionEmblem } from "./emblems";
import { Icon } from "./icons";
import { useWish } from "./wish";

/** date 없이 sheetId 만 있으면 그 일정의 최저가를 보여 준다(테마에 드는 일정이 상품의 일부일 때) */
export interface CardPick { sheetId?: string; date?: string; price?: number | null; pax?: number }

/** 상품 카드: 사진(왼쪽 아래에 지역 그림) 아래에 이름 · 지역 · 요금. 누르면 사진이 상세 화면의 큰 사진 자리로 날아간다. 크기는 놓인 목록(홈의 `.sgl-rail` · 안쪽의 `.sgl-grid`)이 정한다 */
export default function PackageCard({ pkg, pick }: { pkg: PublicPackage; pick?: CardPick }) {
  const photo = useRef<HTMLDivElement>(null);
  const [liked, toggle] = useWish(pkg.id);
  const { start } = useFlight();

  const q = new URLSearchParams();
  if (pick?.sheetId) q.set("sheet", pick.sheetId);
  if (pick?.date) q.set("date", pick.date);
  if (pick?.pax) q.set("pax", String(pick.pax));
  const href = `/sgl/p/${encodeURIComponent(pkg.id)}${q.size ? `?${q}` : ""}`;
  const sheet = pkg.sheets.find((s) => s.id === pick?.sheetId);
  const price = pick?.date ? pick.price ?? null : (sheet ?? pkg).minPrice;
  // 요금과 따로 내는 케어비가 있으면 요금 옆에 적는다(일정마다 다르면 금액 없이)
  const fees = [...new Set((sheet ? [sheet] : pkg.sheets).map((s) => s.careFee?.krw ?? 0))];
  const fee = fees.some(Boolean) ? `케어비${fees.length === 1 ? ` ${won(fees[0])}` : ""} 별도` : "";
  const air = sheet ? sheet.saleType === "air" : pkg.saleTypes.includes("air");
  const tags = sheet ? [sheet.label] : [...new Set(pkg.sheets.map((s) => `${s.nights}박 ${playText(s.holes)}`))].slice(0, 2);

  return (
    <article className="sgl-card">
      <div ref={photo} className="sgl-card__photo"><i style={{ backgroundImage: `url("${sized(pkg.image, CARD_PHOTO_W)}")` }} /><span className="sgl-card__badge"><Emblem name={regionEmblem(pkg.region)} size={28} /></span></div>
      <Link href={href} className="sgl-card__link" aria-label={`${pkg.title} 자세히 보기`}
        onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !photo.current) return; e.preventDefault(); start(photo.current, pkg.image, href); }} />
      <p className="sgl-card__tags">
        {pick?.date && <span className="is-date">{dateShort(pick.date)} 출발</span>}
        {tags.map((t) => <span key={t}>{t}</span>)}
        <span>{air ? "항공 포함" : "현지 합류"}</span>
      </p>
      <button type="button" className={`sgl-heart ${liked ? "is-on" : ""}`} aria-pressed={liked} aria-label={`${pkg.title} ${liked ? "찜 해제" : "찜하기"}`} onClick={toggle}><Icon name="heart" size={24} stroke={1.6} /></button>
      <div className="sgl-card__body">
        <h3 className="sgl-card__name">{pkg.title}</h3>
        <p className="sgl-card__meta">{pkg.country}, {pkg.region}{pkg.airline ? ` · ${pkg.airline}` : ""}</p>
        <p className="sgl-card__price">{price != null ? <>{won(price)}{pick?.date ? "" : "~"} <small>1인</small>{fee && <small className="sgl-card__fee">{fee}</small>}</> : "가격 문의"}</p>
      </div>
    </article>
  );
}
