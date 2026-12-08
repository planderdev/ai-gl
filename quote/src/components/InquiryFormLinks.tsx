"use client";
import Link from "next/link";
import { useState } from "react";

/** 채널별 문의폼 주소. `ch` 값은 `inquiryChannelOf`(src/lib/sgl/config.ts)가 읽는 이름과 같게 둔다 */
const LINKS = [
  { ch: "", label: "홈페이지 · 기본", icon: "ri-global-line" },
  { ch: "insta", label: "인스타그램 프로필용", icon: "ri-instagram-line" },
  { ch: "kakao", label: "카카오 채널용", icon: "ri-kakao-talk-line" },
  { ch: "direct", label: "문자 · 직접 안내용", icon: "ri-message-2-line" },
] as const;

/**
 * 문의관리 위의 자체 문의폼 안내: 공개 상태와 채널별 주소.
 * 주소 끝의 `?ch=` 로 들어온 문의에 그 채널이 적힌다(채널별 요약에 그대로 잡힌다).
 */
export default function InquiryFormLinks({ open }: { open: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  async function copy(ch: string) {
    const url = `${window.location.origin}/sgl-inquiry${ch ? `?ch=${ch}` : ""}`;
    try { await navigator.clipboard.writeText(url); setManual(""); setCopied(ch); window.setTimeout(() => setCopied((c) => (c === ch ? null : c)), 1800); }
    catch { setCopied(null); setManual(url); } // 복사 권한이 없으면 주소를 그대로 보여 준다
  }
  return (
    <section className="admin-card">
      <div className="admin-card__head">
        <h2>문의폼</h2>
        <span className={`admin-chip ${open ? "admin-chip--success" : "admin-chip--gray"}`}>{open ? "공개 중" : "닫힘 · 관리자만 미리보기"}</span>
      </div>
      <div className="admin-card__body space-y-3">
        <p className="text-sm text-[var(--admin-text-muted)]">
          고객이 직접 적는 문의폼입니다. 접수되면 아래 목록에 ‘문의폼’ 표시로 바로 들어옵니다. 채널마다 주소가 달라 어디서 들어온 문의인지 구분됩니다.
          {!open && <> 지금은 닫혀 있어 고객에게는 열리지 않습니다. <b>설정 › 고객 사이트 › 문의폼 공개</b>를 켜면 열립니다.</>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {LINKS.map((l) => (
            <button key={l.ch} type="button" onClick={() => copy(l.ch)} className="admin-btn admin-btn--light admin-btn--xs" title={`/sgl-inquiry${l.ch ? `?ch=${l.ch}` : ""}`}>
              <i className={copied === l.ch ? "ri-check-line" : l.icon} /> {copied === l.ch ? "주소를 복사했습니다" : `${l.label} 주소 복사`}
            </button>
          ))}
          <Link href="/sgl-inquiry" target="_blank" prefetch={false} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-external-link-line" /> {open ? "문의폼 열기" : "미리보기"}</Link>
          <Link href="/mng/cms/settings/sgl" prefetch={false} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-settings-3-line" /> 공개 설정</Link>
        </div>
        {manual && <p className="admin-help break-all" role="status">주소를 자동으로 복사하지 못했습니다. 아래 주소를 직접 복사하세요: <span className="font-mono text-[var(--admin-text)]">{manual}</span></p>}
      </div>
    </section>
  );
}
