import Link from "next/link";
import { MEMBER_COLLECTION } from "@/lib/members/labels";
import type { MemberLookup } from "@/lib/members/vip-match";

/**
 * VIP 사전신청 한 건의 화면에 놓는 칸: 이 사전신청의 휴대폰 번호와 같은 번호로 가입한 회원을 보여 준다
 * (2026-12-26 사용자 결정 — 회원 화면의 ‘VIP 사전신청’ 칸과 짝이다).
 * 회원의 번호는 본인이 직접 적은 값이라 같은 사람인지는 담당자가 확인한다 — 이 칸은 알려 주기만 하고 등급 · 사전신청 상태를 바꾸지 않는다.
 * `lookup` 이 null 이면 회원 목록을 읽지 못한 것이다(사전신청 수정 화면은 그대로 뜬다).
 */
export default function VipMemberPanel({ applicantName, lookup }: { applicantName: string; lookup: MemberLookup | null }) {
  const matches = lookup?.matches ?? [];
  const listLink = <Link href={`/mng/cms/${MEMBER_COLLECTION}`} className="font-semibold text-[var(--admin-primary)] hover:underline">회원 목록</Link>;
  return (
    <section className="admin-card" aria-label="가입한 회원">
      <div className="admin-card__head">
        <div>
          <h2><i className="ri-user-follow-line" /> 가입한 회원</h2>
          <p className="admin-card__desc">이 사전신청의 휴대폰 번호와 같은 번호로 고객 사이트에 가입한 회원을 찾아 보여 줍니다. 회원의 번호는 본인이 직접 적은 값이라(본인 인증 없음) <b>같은 사람인지는 담당자가 확인</b>합니다. 회원 등급과 이 사전신청의 상태는 저절로 바뀌지 않습니다.</p>
        </div>
      </div>
      <div className="admin-card__body space-y-3 text-sm">
        {lookup === null ? (
          <p className="text-[var(--admin-danger)]" role="status">회원 목록을 읽지 못했습니다. 잠시 뒤 화면을 다시 열어 주세요.</p>
        ) : !lookup.phoneOk ? (
          <p className="text-[var(--admin-text-muted)]">이 사전신청의 휴대폰 번호가 비어 있거나 휴대폰 번호 형식이 아니어서 찾지 않았습니다. 번호를 고쳐 저장하면 다시 찾습니다. 그 전에는 {listLink}에서 이름으로 찾아보세요.</p>
        ) : matches.length === 0 ? (
          <p className="text-[var(--admin-text-muted)]">같은 휴대폰 번호로 가입한 회원이 아직 없습니다. 가입할 때 다른 번호를 적었을 수 있으니 필요하면 {listLink}에서 이름으로 찾아보세요.</p>
        ) : (
          <>
            <p><b className="text-[var(--admin-text-strong)]">같은 번호로 가입한 회원이 {matches.length}명 있습니다.</b>{matches.some((m) => m.grade !== "vip") ? " 연회비 입금을 확인했다면 ‘회원 열기’에서 그 회원의 등급을 VIP 로 바꿔 저장하세요." : " 이미 VIP 등급입니다."}</p>
            <div className="overflow-x-auto">
              <table className="admin-table w-full whitespace-nowrap text-sm">
                <thead><tr><th>회원</th><th>이름 견주기</th><th>등급</th><th>상태</th><th>카카오 닉네임</th><th>가입일시</th><th>마지막 로그인</th><th /></tr></thead>
                <tbody>
                  {matches.map((m) => (
                    <tr key={m.id}>
                      <td className="font-semibold text-[var(--admin-text-strong)]">{m.name || "-"}</td>
                      <td>{m.sameName
                        ? <span className="admin-chip admin-chip--success">신청자 이름과 같음</span>
                        : <span className="admin-chip admin-chip--warning" title={`신청자 이름: ${applicantName || "(없음)"} / 회원 이름: ${m.name || "(없음)"}`}>신청자 이름과 다름</span>}</td>
                      <td><span className={`admin-chip ${m.grade === "vip" ? "admin-chip--success" : "admin-chip--gray"}`}>{m.gradeLabel || "-"}</span>{m.grade === "vip" && m.vipSince ? <span className="ml-2 tabular-nums text-[var(--admin-text-muted)]">{m.vipSince.slice(0, 10)}부터</span> : null}</td>
                      <td><span className={`admin-chip ${m.status === "blocked" ? "admin-chip--danger" : "admin-chip--gray"}`}>{m.statusLabel || "-"}</span></td>
                      <td>{m.nickname || "-"}</td>
                      <td className="tabular-nums">{m.createdAt.slice(0, 16).replace("T", " ") || "-"}</td>
                      <td className="tabular-nums">{m.lastLoginAt.slice(0, 16).replace("T", " ") || "-"}</td>
                      <td className="text-right"><Link href={`/mng/cms/${MEMBER_COLLECTION}/${encodeURIComponent(m.id)}`} className="admin-btn admin-btn--light admin-btn--xs">회원 열기</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {matches.some((m) => !m.sameName) && <p className="text-[var(--admin-text-muted)]">이름이 다른 회원은 가족 · 지인의 번호로 신청했거나 가입할 때 번호를 잘못 적었을 수 있습니다. 통화로 확인한 뒤 등급을 바꿔 주세요.</p>}
          </>
        )}
      </div>
    </section>
  );
}
