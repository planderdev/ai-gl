#!/usr/bin/env bash
# 운영 배포 — 올려도 되는 상태인지 먼저 확인한 뒤 저장소 루트에서 `vercel deploy --prod --regions icn1 --yes` 를 돌린다.
#
# 왜 필요한가
#   운영 배포는 Git 자동 배포가 아니라 CLI 가 "지금 이 폴더"를 그대로 올린다(커밋이 아니라 작업 폴더).
#   여러 대화가 같은 폴더를 함께 쓰다 보니, main 에 없는 변경이 섞이거나 뒤처진 폴더가 올라가
#   다른 대화의 변경이 운영에서 빠질 수 있다. 그래서 배포 전에 두 가지를 확인한다.
#     ① 작업 트리가 깨끗한가 (커밋하지 않은 변경 · 추적하지 않는 파일이 없다)
#     ② 지금 커밋이 origin/main 과 같은가 (푸시하지 않은 커밋도, 받지 않은 커밋도 없다)
#
# 쓰는 법
#   npm --prefix quote run deploy:prod              확인한 뒤 운영 배포
#   npm --prefix quote run deploy:prod -- --check   확인만 하고 배포하지 않는다
#   npm --prefix quote run deploy:prod -- --staged  확인한 뒤 운영 빌드를 만들되 도메인은 붙이지 않는다(손님에게 보이지 않는다).
#                                                   찍힌 배포 주소에서 확인한 뒤 `vercel promote <주소>` 로 운영에 올린다(다시 빌드하지 않는다 — `--yes` 는 붙이지 않는다).
#                                                   운영 환경 변수로 돌므로 그 주소에서는 읽기만 한다(저장하면 운영 자료가 바뀐다).
#
# 워크트리에서도 된다: `.vercel/project.json` 이 없으면 메인 폴더의 것을 읽어 환경 변수로 넘긴다
# (워크트리에 파일을 만들지 않는다). 브랜치 이름은 보지 않는다 — 커밋이 origin/main 과 같으면 된다.
set -euo pipefail

# 함수 리전 — 데이터베이스(Supabase · 서울) 옆에서 돌린다. 배포 요청에 직접 싣는다:
# 메인 폴더의 `.vercel/project.json` 에는 Root Directory 정보가 없어 CLI 가 `quote/vercel.json` 을 읽지 않는다(워크트리에서는 읽는다).
# 두 길이 같은 리전으로 뜨도록 설정 파일이 아니라 옵션으로 넘긴다. 리전을 바꿀 때는 이 값 하나를 고친다(프로젝트 설정의 기본 리전보다 앞선다).
region="icn1"

die() { printf '배포하지 않았습니다: %s\n' "$*" >&2; exit 1; }

check_only=0
staged=0
for arg in "$@"; do
  case "$arg" in
    --check) check_only=1 ;;
    --staged) staged=1 ;;
    *) die "모르는 옵션입니다: $arg (쓸 수 있는 옵션: --check · --staged)" ;;
  esac
done

root="$(git rev-parse --show-toplevel 2>/dev/null)" || die "git 저장소 안에서 실행하세요."
cd "$root"

# ① 깨끗한 작업 트리
dirty="$(git status --porcelain)"
if [ -n "$dirty" ]; then
  printf '%s\n' "$dirty" | head -20 >&2
  die "커밋하지 않은 변경이 있습니다(위 목록). 이 폴더를 그대로 올리면 main 에 없는 내용이 운영에 올라갑니다."
fi

# ② origin/main 과 같은 커밋
git fetch --quiet origin main || die "origin/main 을 가져오지 못했습니다(네트워크 · 로그인 확인)."
head_sha="$(git rev-parse HEAD)"
main_sha="$(git rev-parse origin/main)"
if [ "$head_sha" != "$main_sha" ]; then
  ahead="$(git rev-list --count origin/main..HEAD)"
  behind="$(git rev-list --count HEAD..origin/main)"
  die "지금 커밋($(git rev-parse --short HEAD))이 origin/main($(git rev-parse --short origin/main))과 다릅니다 — 푸시하지 않은 커밋 ${ahead}개 · 받지 않은 커밋 ${behind}개. 먼저 푸시하거나 최신 main 을 받은 뒤 다시 실행하세요."
fi

# Vercel 프로젝트 연결 — 이 폴더에 없으면 메인 폴더의 연결을 쓴다
if [ ! -f .vercel/project.json ] && { [ -z "${VERCEL_ORG_ID:-}" ] || [ -z "${VERCEL_PROJECT_ID:-}" ]; }; then
  main_wt="$(git worktree list --porcelain | sed -n 's/^worktree //p' | head -1)"
  link="$main_wt/.vercel/project.json"
  [ -f "$link" ] || die ".vercel/project.json 이 없습니다(메인 폴더에도 없음). 프로젝트 카드에 적힌 팀 · 프로젝트로 연결한 뒤 다시 실행하세요."
  VERCEL_ORG_ID="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).orgId || "")' "$link")"
  VERCEL_PROJECT_ID="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).projectId || "")' "$link")"
  { [ -n "$VERCEL_ORG_ID" ] && [ -n "$VERCEL_PROJECT_ID" ]; } || die "메인 폴더의 .vercel/project.json 에서 팀 · 프로젝트를 읽지 못했습니다."
  export VERCEL_ORG_ID VERCEL_PROJECT_ID
  echo "Vercel 연결: 메인 폴더($main_wt)의 것을 씁니다."
fi

echo "확인 완료: $(git log -1 --format='%h %s') — origin/main 과 같고 작업 트리가 깨끗합니다."
if [ "$check_only" = 1 ]; then
  echo "(--check: 배포하지 않고 끝냅니다)"
  exit 0
fi

if [ "$staged" = 1 ]; then
  echo "도메인을 붙이지 않는 운영 배포입니다 — 운영 주소는 지금 배포 그대로입니다. 확인한 뒤 \`vercel promote <찍힌 주소>\` 로 올립니다."
  exec vercel deploy --prod --skip-domain --regions "$region" --yes
fi

exec vercel deploy --prod --regions "$region" --yes
