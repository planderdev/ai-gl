"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatPhone, isValidPhone, normalizePhone, type PublicPackage } from "@/lib/sgl/config";
import { failText, Field, post, reloadTo } from "./Forms";
import PackageCard from "./PackageCard";
import { clearRecent, useRecentIds, useWishIds } from "./wish";

const loginAgain = (path: string) => reloadTo(`/sgl/login?next=${encodeURIComponent(path)}`);

/**
 * 예약 가져오기: 예약번호 + 예약자 휴대폰 번호로 예약을 마이페이지 예약 내역에 담는다(예약 조회와 같은 확인).
 * 로그인하지 않고 접수한 예약, 전화 · 상담으로 진행해 담당자가 만들어 준 예약을 담을 때 쓴다.
 */
export function ClaimBookingForm({ tel }: { tel: string }) {
  const router = useRouter();
  const [no, setNo] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setDone("");
    if (no.trim().length < 6 || !isValidPhone(normalizePhone(phone))) { setError("예약번호와 예약자 휴대폰 번호를 정확히 입력해 주세요."); return; }
    setBusy(true); setError("");
    const r = await post<{ ok: true; added: boolean }>("/api/public/sgl/me/bookings", { no, phone });
    setBusy(false);
    if (r.ok) { setDone(r.data.added ? "예약을 내역에 담았어요." : "이미 내역에 있는 예약이에요."); setNo(""); setPhone(""); router.refresh(); return; }
    if (r.status === 401) { loginAgain("/sgl/me/bookings"); return; }
    setError(r.status === 404 || r.status === 422 ? "일치하는 예약을 찾지 못했어요. 예약번호와 예약할 때 적은 휴대폰 번호를 다시 확인해 주세요." : failText(r, tel));
  }
  return (
    <form className="sgl-form" onSubmit={submit} noValidate>
      <div className="sgl-form__row">
        <Field id="claim-no" label="예약번호" help="SGL로 시작하는 번호"><input id="claim-no" className="sgl-input" value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={30} placeholder="SGL261122ABCDE" /></Field>
        <Field id="claim-phone" label="예약자 휴대폰 번호" help="예약할 때 적은 번호"><input id="claim-phone" className="sgl-input" type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} autoComplete="off" placeholder="010-1234-5678" /></Field>
      </div>
      {error && <p className="sgl-alert sgl-alert--bad" role="alert">{error}</p>}
      {done && <p className="sgl-alert sgl-alert--ok" role="status">{done}</p>}
      <div><button type="submit" className="sgl-btn" disabled={busy}>{busy ? "찾는 중…" : "예약 가져오기"}</button></div>
    </form>
  );
}

/** 가져온 예약을 내역에서 뺀다(예약은 그대로). 한 번 더 물은 뒤에 뺀다 */
export function UnlinkBooking({ no, tel }: { no: string; tel: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    if (busy) return;
    setBusy(true); setError("");
    const r = await post<{ ok: true }>("/api/public/sgl/me/bookings/remove", { no });
    if (r.ok) { router.refresh(); return; }
    setBusy(false);
    if (r.status === 401) { loginAgain("/sgl/me/bookings"); return; }
    setError(failText(r, tel));
  }
  if (!asking) return <button type="button" className="sgl-trip__drop" onClick={() => setAsking(true)}>내역에서 빼기</button>;
  return (
    <span className="sgl-trip__ask" role="group" aria-label={`예약 ${no} 내역에서 빼기`}>
      <span>내역에서만 빠지고 예약은 그대로예요.</span>
      <button type="button" className="sgl-trip__drop" onClick={remove} disabled={busy}>{busy ? "빼는 중…" : "빼기"}</button>
      <button type="button" className="sgl-trip__drop" onClick={() => setAsking(false)} disabled={busy}>그대로 두기</button>
      {error && <span className="sgl-error" role="alert">{error}</span>}
    </span>
  );
}

/** 마이페이지 홈의 찜 줄에 적는 개수(브라우저에서 읽는다) */
export function WishCount() {
  const n = useWishIds().length;
  return <>{n > 0 ? `찜한 상품 ${n}개` : "마음에 드는 상품의 하트를 눌러 담아 보세요"}</>;
}

/**
 * 찜한 상품 · 최근 본 상품. 둘 다 이 브라우저에 저장된 목록이라(로그인과 이어져 있지 않다) 공개 상품 목록에서 그 id 만 골라 그린다.
 * 판매가 끝나 목록에서 빠진 상품은 보이지 않는다.
 */
export function WishBoard({ packages }: { packages: PublicPackage[] }) {
  const wish = useWishIds(), recent = useRecentIds();
  const byId = new Map(packages.map((p) => [p.id, p]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p): p is PublicPackage => !!p);
  const liked = pick(wish), seen = pick(recent);
  return (
    <>
      <section className="sgl-me__section" aria-labelledby="me-wish">
        <h2 className="sgl-h3" id="me-wish">찜한 상품 {liked.length > 0 && <span className="sgl-me__count">{liked.length}</span>}</h2>
        {liked.length ? <div className="sgl-grid">{liked.map((p) => <PackageCard key={p.id} pkg={p} />)}</div> : (
          <div className="sgl-empty"><b>찜한 상품이 아직 없어요</b>상품 사진의 하트를 누르면 여기에 모입니다.<p style={{ margin: "18px 0 0" }}><Link className="sgl-btn" href="/#stays">골프여행 상품 보기</Link></p></div>
        )}
      </section>
      {seen.length > 0 && (
        <section className="sgl-me__section" aria-labelledby="me-recent">
          <h2 className="sgl-h3" id="me-recent">최근 본 상품 <button type="button" className="sgl-me__clear" onClick={clearRecent}>기록 지우기</button></h2>
          <div className="sgl-grid">{seen.map((p) => <PackageCard key={p.id} pkg={p} />)}</div>
        </section>
      )}
      <p className="sgl-small" style={{ marginTop: 28 }}>찜 · 최근 본 상품은 이 기기의 브라우저에만 저장됩니다. 다른 기기나 브라우저에서는 보이지 않아요.</p>
    </>
  );
}
