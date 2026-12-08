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
import { alimtalkStatus } from "@/lib/notify/alimtalk";

export const dynamic = "force-dynamic";
export default async function SettingsPage({ params }: PageProps<"/mng/cms/settings/[tab]">) {
  const tab = settingsTabById(decodeId((await params).tab));
  if (!tab) notFound();
  const value = await getSiteSettings();
  // 알림 설정 탭에는 저장 폼 아래에 연동 상태 · 시험 발송 · 권장 템플릿 문안 · 발송 기록을 함께 보여 준다
  const notify = tab.id === "notify" ? await alimtalkStatus() : null;
  // 알림 설정을 바꾸고 시험 발송하는 일은 관리자만(서버가 막고, 화면은 버튼을 잠그고 이유를 보여 준다)
  const actor = notify ? await currentActor() : null;
  const notifyLock = notify && !canActor(actor, "notify.manage") ? denyMessage(actor, "notify.manage") : "";
  return (
    <>
      <PageHead crumb="설정" title={tab.label} desc={notify ? "문의폼으로 문의가 들어오면 담당자와 고객에게 카카오 알림톡을 보냅니다(솔라피). 값을 바꾼 뒤에는 저장을 눌러야 아래 상태와 시험 발송에 반영됩니다." : "사이트 운영 설정입니다. 캐디스 관리자(PHP)의 settings.json 과 같은 키를 사용합니다."} actions={SETTINGS_TABS.map((t) => <Link key={t.id} href={`/mng/cms/settings/${t.id}`} className={`admin-btn ${t.id === tab.id ? "admin-btn--primary" : "admin-btn--light"}`}>{t.label}</Link>)} />
      <SettingsForm sections={tab.sections} value={value} key={tab.id} lockNote={notifyLock} />
      {notify && <AlimtalkPanel status={notify} brand={String(value.sgl_brand_name ?? "")} lockNote={notifyLock} />}
    </>
  );
}
