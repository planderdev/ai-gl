/**
 * Postgres(Supabase) 저장소의 테이블 정의. 스키마 이름만 바꿔 운영(`aigl`) · 리허설 · 시험에 같은 정의를 쓴다.
 * 여러 번 돌려도 같은 결과가 되게 적는다(if not exists · or replace).
 *
 * - docs          : 지금의 JSON 한 건 = 한 행. `data` 는 json(jsonb 아님) — 키 순서와 원문을 그대로 둔다
 *                   (저장한 값과 새 값을 직렬화해 견주는 코드가 있어, 키 순서가 바뀌면 동작이 달라진다).
 * - collections   : 컬렉션이 Blob 에서 통째 파일(file)인지 건별 파일(record)인지 — 되돌릴 때 같은 모양으로 쓴다.
 * - singletons    : 설정처럼 한 덩어리인 문서(settings · cms-settings · agent-usage).
 * - docs_history  : 고치거나 지우기 전의 값. 보관 규칙은 history_rules.
 * - meta          : 복사 · 전환 기록.
 */
export const DEFAULT_PG_SCHEMA = "aigl";
export const isSchemaName = (s: string) => /^[a-z_][a-z0-9_]{0,40}$/.test(s);
export function pgSchemaName(): string {
  const s = (process.env.STORE_PG_SCHEMA ?? DEFAULT_PG_SCHEMA).trim();
  if (!isSchemaName(s)) throw new Error("STORE_PG_SCHEMA 는 영문 소문자 · 숫자 · 밑줄만 씁니다");
  return s;
}

/** 규칙이 없는 컬렉션의 기본값: 고친 이력만 30일, 지운 건은 남기지 않는다(개인정보가 들 수 있는 쪽을 기본으로 본다) */
export const HISTORY_DEFAULT_DAYS = 30;
export interface HistoryRule { collection: string; keepDays: number; keepDeleted: boolean }
/** 개인정보가 없는 기준 자료: 지운 건도 90일 남긴다(잘못 지운 여행상품 · 원가표를 되살릴 수 있게) */
const MASTER = [
  "products", "product-groups", "hotels", "golf-courses", "vehicle-rules", "itinerary-templates",
  "cms-products", "cms-hotels", "cms-events", "cms-notices", "cms-faqs", "cms-banners", "cms-vip-benefits",
  "cms-sgl-posters", "cms-sgl-sections", "cms-message-templates", "cms-carriers", "cms-fuel-surcharges", "cms-departments",
  "cms-taxonomy-countries", "cms-taxonomy-regions", "cms-taxonomy-themes", "cms-taxonomy-badges",
];
/** 이력을 남기지 않는 것: 수집 결과(다시 모을 수 있다) · 기록 자체가 로그인 것(보관 기간이 따로 있다) · 여권 정보 · 사용량 카운터 */
const NO_HISTORY = [
  "fares", "vehicle-fares", "fare-requests",
  "login-logs", "alimtalk-log", "account-grant-logs", "inquiry-cleanups", "customer-imports",
  "inquiry-passports", "@agent-usage",
];
export const HISTORY_RULES: HistoryRule[] = [
  ...MASTER.map((collection) => ({ collection, keepDays: 90, keepDeleted: true })),
  ...NO_HISTORY.map((collection) => ({ collection, keepDays: 0, keepDeleted: false })),
];

export function schemaSql(schema: string): string {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  const s = `"${schema}"`;
  return `
create schema if not exists ${s};

create table if not exists ${s}.docs (
  collection text not null,
  id         text not null,
  data       json not null,
  seq        bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
create index if not exists docs_collection_seq on ${s}.docs (collection, seq);

create table if not exists ${s}.collections (
  name       text primary key,
  kind       text not null check (kind in ('file', 'record')),
  created_at timestamptz not null default now()
);

create table if not exists ${s}.singletons (
  name       text primary key,
  data       json not null,
  updated_at timestamptz not null default now()
);

create table if not exists ${s}.docs_history (
  hid        bigint generated always as identity primary key,
  collection text not null,
  id         text not null,
  op         text not null check (op in ('U', 'D')),
  data       json not null,
  changed_at timestamptz not null default now()
);
create index if not exists docs_history_lookup on ${s}.docs_history (collection, id, changed_at desc);
create index if not exists docs_history_changed on ${s}.docs_history (changed_at);

create table if not exists ${s}.history_rules (
  collection   text primary key,
  keep_days    integer not null check (keep_days >= 0),
  keep_deleted boolean not null default false
);

create table if not exists ${s}.meta (
  key        text primary key,
  value      json not null,
  updated_at timestamptz not null default now()
);

create or replace function ${s}.docs_track() returns trigger language plpgsql set search_path = '' as $fn$
declare
  days integer := ${HISTORY_DEFAULT_DAYS};
  keep_del boolean := false;
  r record;
begin
  select h.keep_days, h.keep_deleted into r from ${s}.history_rules h where h.collection = old.collection;
  if found then days := r.keep_days; keep_del := r.keep_deleted; end if;
  if tg_op = 'DELETE' then
    if days > 0 and keep_del then
      insert into ${s}.docs_history (collection, id, op, data) values (old.collection, old.id, 'D', old.data);
    else
      -- 지운 건은 이전 값도 함께 지운다(삭제가 곧 파기인 자료)
      delete from ${s}.docs_history h where h.collection = old.collection and h.id = old.id;
    end if;
    return old;
  end if;
  if days > 0 and new.data::text is distinct from old.data::text then
    insert into ${s}.docs_history (collection, id, op, data) values (old.collection, old.id, 'U', old.data);
  end if;
  return new;
end
$fn$;
drop trigger if exists docs_track on ${s}.docs;
create trigger docs_track after update or delete on ${s}.docs for each row execute function ${s}.docs_track();

create or replace function ${s}.singletons_track() returns trigger language plpgsql set search_path = '' as $fn$
declare
  days integer := ${HISTORY_DEFAULT_DAYS};
  r record;
begin
  select h.keep_days into r from ${s}.history_rules h where h.collection = '@' || old.name;
  if found then days := r.keep_days; end if;
  if days > 0 and new.data::text is distinct from old.data::text then
    insert into ${s}.docs_history (collection, id, op, data) values ('@' || old.name, old.name, 'U', old.data);
  end if;
  return new;
end
$fn$;
drop trigger if exists singletons_track on ${s}.singletons;
create trigger singletons_track after update on ${s}.singletons for each row execute function ${s}.singletons_track();

create or replace function ${s}.purge_history() returns integer language plpgsql set search_path = '' as $fn$
declare n integer;
begin
  delete from ${s}.docs_history h
   where h.changed_at < now() - make_interval(days => coalesce(
     (select r.keep_days from ${s}.history_rules r where r.collection = h.collection), ${HISTORY_DEFAULT_DAYS}));
  get diagnostics n = row_count;
  return n;
end
$fn$;

alter table ${s}.docs enable row level security;
alter table ${s}.collections enable row level security;
alter table ${s}.singletons enable row level security;
alter table ${s}.docs_history enable row level security;
alter table ${s}.history_rules enable row level security;
alter table ${s}.meta enable row level security;
`;
}

/** 보관 규칙의 기본 줄. 이미 있는 줄은 건드리지 않는다(운영에서 고친 값을 덮어쓰지 않게) */
export function historyRulesSql(schema: string): string {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  const rows = HISTORY_RULES.map((r) => `('${r.collection.replace(/'/g, "''")}', ${r.keepDays}, ${r.keepDeleted})`).join(",\n  ");
  return `insert into "${schema}".history_rules (collection, keep_days, keep_deleted) values\n  ${rows}\non conflict (collection) do nothing;\n`;
}

export const purgeJobName = (schema: string) => `${schema}-purge-history`;
/**
 * 기간이 지난 이력을 매일 03:17(한국 시각 — UTC 18:17)에 지우는 일정(pg_cron). 같은 이름으로 다시 걸면 그 일정을 고친다.
 * 이 일정이 없으면 고치기 전 값이 기한 없이 남는다 — `store:pg status` 가 있는지 알려 준다.
 */
export function purgeScheduleSql(schema: string) {
  if (!isSchemaName(schema)) throw new Error("invalid schema name");
  return `create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('${purgeJobName(schema)}', '17 18 * * *', $cron$select "${schema}".purge_history()$cron$);`;
}
