import Link from "next/link";
import PageHead from "@/components/PageHead";
import AccountGrantBoard from "@/components/AccountGrantBoard";
import { requirePage } from "@/lib/auth/access";
import { accountGrantLogs, listAccounts } from "@/lib/auth/accounts";
import { GRANTABLE, permInfo } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

/** UTC ISO → 한국시간 "26-12-26 14:03" */
const kst = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(2, 16).replace("T", " ") : "");

/**
 * 설정 › 계정 권한: 담당자마다 맡은 일이 달라서(2026-12-26 사용자 요청) 관리자만 하던 일을 계정별로 하나씩 열어 준다.
 * 지정된 관리자만 연다(`access.manage` — 관리자 지정 전에는 모든 계정이 관리자라 열어 줄 것이 없어 닫혀 있다).
 * 계정을 만들고 지우는 일 · 누가 관리자인지는 여기서 바꾸지 않는다(환경 변수).
 */
export default async function AccountsPage() {
  const actor = await requirePage("access.manage");
  const [rows, logs] = await Promise.all([listAccounts(), accountGrantLogs()]);
  const perms = GRANTABLE.map(permInfo), labelOf = Object.fromEntries(perms.map((p) => [p.key, p.label])) as Record<string, string>;
  const live = rows.filter((r) => !r.gone);
  return (
    <>
      <PageHead
        crumb="설정"
        title="계정 권한"
        desc={<>담당자마다 맡은 일이 달라서, 관리자만 하던 일을 <b>계정별로 하나씩</b> 열어 줍니다. 열거나 닫으면 몇 초 안에 적용되고 그 계정이 다시 로그인하지 않아도 됩니다. 계정을 새로 만들거나 관리자를 바꾸는 일은 이 화면에서 하지 않습니다(시스템 운영 담당자에게 요청). 누가 로그인했는지는 <Link href="/mng/logs/logins" className="underline">로그인 이력</Link>에서 봅니다.</>}
        stats={[
          { label: "계정", value: `${live.length}개` },
          { label: "관리자", value: `${live.filter((r) => r.role === "admin").length}개` },
          { label: "담당자", value: `${live.filter((r) => r.role === "staff").length}개` },
          { label: "열어 줄 수 있는 기능", value: `${perms.length}가지` },
        ]}
      />
      <AccountGrantBoard
        me={actor.name}
        perms={perms}
        rows={rows.map((r) => ({ id: r.id, name: r.name, role: r.role, applies: r.applies, perms: r.perms, updatedWhen: kst(r.updatedAt), updatedBy: r.updatedBy, gone: r.gone }))}
        logs={logs.map((l) => ({ id: l.id, when: kst(l.at), by: l.by, account: l.account, added: l.added.map((p) => labelOf[p] ?? p), removed: l.removed.map((p) => labelOf[p] ?? p) }))}
      />
    </>
  );
}
