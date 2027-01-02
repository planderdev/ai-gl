import Link from "next/link";
import { notFound } from "next/navigation";
import AlimtalkPanel from "@/components/AlimtalkPanel";
import PageHead from "@/components/PageHead";
import SettingsForm from "@/components/SettingsForm";
import { decodeId } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { canActor, denyMessage } from "@/lib/auth/roles";
import { SETTINGS_TABS, settingsTabById } from "@/lib/cms/schema";
import { getSiteSettings } from "@/lib/cms/service";
import { agentStatus } from "@/lib/agent/llm";
import { alimtalkStatus } from "@/lib/notify/alimtalk";
import { PRIVACY_FIELDS } from "@/lib/sgl/privacy";

export const dynamic = "force-dynamic";
export default async function SettingsPage({ params }: PageProps<"/mng/cms/settings/[tab]">) {
  const tab = settingsTabById(decodeId((await params).tab));
  if (!tab) notFound();
  const value = await getSiteSettings();
  // 알림 설정 탭에는 저장 폼 아래에 연동 상태 · 시험 발송 · 권장 템플릿 문안 · 발송 기록을 함께 보여 준다
  const notify = tab.id === "notify" ? await alimtalkStatus() : null;
  // 알림 설정을 바꾸고 시험 발송하는 일은 관리자만(서버가 막고, 화면은 버튼을 잠그고 이유를 보여 준다)
  const agent = tab.id === "agent";
  // 개인정보처리방침 두 칸이 있는 탭(고객 사이트): 고칠 수 없는 계정에는 그 두 칸만 읽기 전용으로 보인다(나머지 칸은 그대로 저장된다)
  const hasPrivacyFields = tab.sections.some((s) => s.fields.some((f) => (PRIVACY_FIELDS as readonly string[]).includes(f.name)));
  const actor = notify || agent || hasPrivacyFields ? await currentActor() : null;
  const privacyLock = hasPrivacyFields && !canActor(actor, "privacy.manage") ? denyMessage(actor, "privacy.manage") : "";
  const notifyLock = notify && !canActor(actor, "notify.manage") ? denyMessage(actor, "notify.manage") : "";
  // 에이전트 설정(AI 채팅 · AI 로 보내는 범위)도 관리자만 바꾼다
  const agentLock = agent && !canActor(actor, "agent.manage") ? denyMessage(actor, "agent.manage") : "";
  const agentState = agent ? await agentStatus() : null;
  return (
    <>
      <PageHead crumb="설정" title={tab.label} desc={agent ? "업무 에이전트의 AI 채팅을 켜고, AI 로 보내는 범위와 하루 한도를 정합니다. 브리핑 · 다음 할 일 · 검수는 이 설정과 상관없이 늘 켜져 있습니다." : notify ? "문의폼으로 문의가 들어오면 담당자와 고객에게 카카오 알림톡을 보냅니다(솔라피). 값을 바꾼 뒤에는 저장을 눌러야 아래 상태와 시험 발송에 반영됩니다." : "사이트 운영 설정입니다. 캐디스 관리자(PHP)의 settings.json 과 같은 키를 사용합니다."} actions={SETTINGS_TABS.map((t) => <Link key={t.id} href={`/mng/cms/settings/${t.id}`} className={`admin-btn ${t.id === tab.id ? "admin-btn--primary" : "admin-btn--light"}`}>{t.label}</Link>)} />
      {agentState && <p role="status" className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm"><i className={agentState.ready ? "ri-checkbox-circle-line" : "ri-information-line"} /> {agentState.ready ? `AI 채팅이 열려 있습니다 · 모델 ${agentState.model} · 오늘 ${agentState.usedToday}/${agentState.dailyMax}번` : agentState.note} <Link href="/mng/agent" className="font-bold text-[var(--admin-primary)]">업무 에이전트 열기</Link></p>}
      <SettingsForm sections={tab.sections} value={value} key={tab.id} lockNote={notifyLock || agentLock} lockedFields={privacyLock ? Object.fromEntries(PRIVACY_FIELDS.map((k) => [k, privacyLock])) : undefined} />
      {notify && <AlimtalkPanel status={notify} brand={String(value.sgl_brand_name ?? "")} lockNote={notifyLock} />}
    </>
  );
}
