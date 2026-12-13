#!/usr/bin/env bash
# 规范 E2E 入口：应用仍在原测试栈，只有浏览器驱动使用固定的 Linux/字体镜像。
set -euo pipefail

fail() { printf 'e2e-browser: %s\n' "$*" >&2; exit 2; }
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || fail '请在 Linux x86_64 构建机执行，不在本机模拟规范截图。'
[[ -n ${E2E_BASE_URL:-} ]] || fail '必须显式设置隔离测试站点 E2E_BASE_URL；本入口不启动预览服务。'

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
# 构建单独显式执行；此处只核对版本、配方标签与平台，并取得不可变image ID。
image=$(node "$root/scripts/e2e-browser-image.mjs" resolve)
args=(run --rm --init --pull=never --platform linux/amd64 --network host --ipc host
  --user "$(id -u):$(id -g)" --workdir "$root/apps/web" --volume "$root:$root"
  --env HOME=/tmp --env LANG=C.UTF-8 --env LC_ALL=C.UTF-8 --env TZ=UTC)

# 只传测试所需变量；不导入 .env，不继承宿主字体配置、自定义浏览器或任意凭证。
for name in E2E_BASE_URL DATABASE_URL BANGUMI_FIXTURE_URL PLAYWRIGHT_HTML_OUTPUT_DIR CI GITHUB_ACTIONS GITHUB_WORKSPACE SAO_HOME_STATE_URL SAO_HOME_FAULT_FILE SAO_HOME_EVIDENCE_DIR; do
  if [[ ${!name+x} ]]; then args+=(--env "$name"); fi
done
if [[ -n ${E2E_ARTIFACTS_DIR:-} ]]; then
  [[ $E2E_ARTIFACTS_DIR == /* && -d $E2E_ARTIFACTS_DIR ]] || fail 'E2E_ARTIFACTS_DIR 必须是已存在的绝对目录。'
  args+=(--volume "$E2E_ARTIFACTS_DIR:$E2E_ARTIFACTS_DIR")
fi

printf 'e2e-browser: linux/amd64 · %s\n' "$image" >&2
exec docker "${args[@]}" "$image" node node_modules/@playwright/test/cli.js test "$@"
