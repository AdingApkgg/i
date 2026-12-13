import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../../../../scripts/e2e-browser.sh", import.meta.url));
const baseImage = `mcr.microsoft.com/playwright:v1.65.0-noble@sha256:${"a".repeat(64)}`;
const image = `sha256:${"b".repeat(64)}`;
const temporary: string[] = [];

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "i e2e browser "));
  temporary.push(root);
  for (const path of [
    "scripts",
    ".github/ci/browser",
    "apps/web/node_modules/@playwright/test",
    "bin",
  ])
    mkdirSync(join(root, path), { recursive: true });
  if (existsSync(script)) copyFileSync(script, join(root, "scripts/e2e-browser.sh"));
  for (const relative of [
    "scripts/e2e-browser-image.mjs",
    ".github/ci/browser/Dockerfile",
    ".github/ci/browser/fonts.lock.json",
    ".github/ci/browser/99-test-noto.conf",
  ]) {
    const path = fileURLToPath(new URL(`../../../../${relative}`, import.meta.url));
    if (existsSync(path)) copyFileSync(path, join(root, relative));
  }
  writeFileSync(join(root, ".github/ci/playwright-image.txt"), `${baseImage}\n`);
  writeFileSync(
    join(root, "apps/web/package.json"),
    JSON.stringify({ devDependencies: { "@playwright/test": "1.65.0" } }),
  );
  writeFileSync(
    join(root, "apps/web/node_modules/@playwright/test/package.json"),
    JSON.stringify({ version: "1.65.0" }),
  );
  writeFileSync(join(root, "apps/web/node_modules/@playwright/test/cli.js"), "");
  const record = join(root, "docker-args.json");
  // 替身只截获外部 Docker 边界；被测的路径、版本、白名单与退出码逻辑均执行真实脚本。
  writeFileSync(
    join(root, "bin/docker"),
    `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'image' && args[1] === 'inspect') {
  if (process.env.FAKE_MISSING_IMAGE === '1') process.exit(1);
  const recipe = process.env.FAKE_RECIPE_MISMATCH === '1' ? 'wrong' : (args.at(-1).split('noto-')[1] || '');
  console.log(JSON.stringify([{ Id: 'sha256:' + 'b'.repeat(64), Os: 'linux', Architecture: process.env.FAKE_IMAGE_ARCH || 'amd64', Config: { Labels: { 'cc.saop.e2e.recipe': recipe, 'cc.saop.e2e.playwright': '1.65.0' } } }]));
  process.exit(0);
}
if (args[0] !== 'run') process.exit(99);
fs.writeFileSync(process.env.FAKE_DOCKER_RECORD, JSON.stringify(args));
process.exit(Number(process.env.FAKE_RUN_CODE || '0'));
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, "bin/uname"),
    "#!/usr/bin/env node\nconsole.log(process.argv[2] === '-m' ? 'x86_64' : (process.env.FAKE_SYSTEM || 'Linux'));\n",
    { mode: 0o755 },
  );
  return {
    root,
    record,
    run(args: string[] = [], env: Record<string, string> = {}) {
      return spawnSync("bash", [join(root, "scripts/e2e-browser.sh"), ...args], {
        cwd: root,
        encoding: "utf8",
        timeout: 5_000,
        env: {
          ...process.env,
          PATH: `${join(root, "bin")}:${process.env.PATH}`,
          E2E_BASE_URL: "http://127.0.0.1:13260",
          DATABASE_URL: "postgres://ci:ci@127.0.0.1:25493/ci",
          BANGUMI_FIXTURE_URL: "http://127.0.0.1:3414",
          PLAYWRIGHT_HTML_OUTPUT_DIR: "playwright-gate-report",
          CI: "1",
          GITHUB_WORKSPACE: root,
          E2E_CHROMIUM_PATH: "/host/chrome",
          FONTCONFIG_FILE: "/host/private-fonts.conf",
          SECRET_CANARY: "not-a-real-secret",
          FAKE_DOCKER_RECORD: record,
          ...env,
        },
      });
    },
    args(): string[] {
      return JSON.parse(readFileSync(record, "utf8"));
    },
  };
}

function values(args: string[], name: string, short?: string) {
  const matches: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === undefined) continue;
    if (argument === name || (short && argument === short)) {
      const value = args[index + 1];
      if (value !== undefined) matches.push(value);
    } else if (argument.startsWith(`${name}=`)) {
      matches.push(argument.slice(name.length + 1));
    }
  }
  return matches;
}

describe("固定浏览器容器入口", () => {
  it("保持测试参数和宿主UID，固定镜像/架构，且不泄漏宿主浏览器、字体或任意环境变量", () => {
    const test = fixture();
    const result = test.run(["--config=playwright.gate.config.ts", "--output=e2e/.gate-results"]);
    expect(result.status, result.stderr).toBe(0);
    const args = test.args();
    expect(values(args, "--platform")).toEqual(["linux/amd64"]);
    expect(values(args, "--network")).toEqual(["host"]);
    expect(values(args, "--ipc")).toEqual(["host"]);
    expect(values(args, "--pull")).toEqual(["never"]);
    expect(values(args, "--user", "-u")).toEqual([`${process.getuid!()}:${process.getgid!()}`]);
    expect(values(args, "--volume", "-v")).toContain(`${test.root}:${test.root}`);
    expect(values(args, "--workdir", "-w")).toEqual([join(test.root, "apps/web")]);
    const env = values(args, "--env", "-e");
    expect(env).toEqual(
      expect.arrayContaining([
        "HOME=/tmp",
        "E2E_BASE_URL",
        "DATABASE_URL",
        "BANGUMI_FIXTURE_URL",
        "CI",
        "PLAYWRIGHT_HTML_OUTPUT_DIR",
      ]),
    );
    expect(env).not.toContain("E2E_CHROMIUM_PATH");
    expect(env).not.toContain("FONTCONFIG_FILE");
    expect(env).not.toContain("SECRET_CANARY");
    expect(args.slice(args.indexOf(image))).toEqual([
      image,
      "node",
      "node_modules/@playwright/test/cli.js",
      "test",
      "--config=playwright.gate.config.ts",
      "--output=e2e/.gate-results",
    ]);
    expect(args).toContain("--init");
    expect(args).toContain("--rm");
    expect(args).not.toContain("--privileged");
  });

  it("没有显式测试站点时拒绝运行，避免在容器内隐式启动预览服务", () => {
    const test = fixture();
    expect(test.run([], { E2E_BASE_URL: "" }).status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("镜像和项目/已安装Playwright版本不一致时在启动容器前失败", () => {
    const test = fixture();
    writeFileSync(
      join(test.root, "apps/web/node_modules/@playwright/test/package.json"),
      '{"version":"1.64.1"}',
    );
    expect(test.run().status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("拒绝只有可变tag而没有内容摘要的镜像", () => {
    const test = fixture();
    writeFileSync(
      join(test.root, ".github/ci/playwright-image.txt"),
      "mcr.microsoft.com/playwright:v1.65.0-noble\n",
    );
    expect(test.run().status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("镜像未准备时失败而不是由docker run静默联网换环境", () => {
    const test = fixture();
    expect(test.run([], { FAKE_MISSING_IMAGE: "1" }).status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("拒绝配方标签不符的镜像，不能仅凭tag存在就运行旧字体环境", () => {
    const test = fixture();
    expect(test.run([], { FAKE_RECIPE_MISMATCH: "1" }).status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("拒绝错误架构的镜像，不能把其他平台结果当作规范截图", () => {
    const test = fixture();
    expect(test.run([], { FAKE_IMAGE_ARCH: "arm64" }).status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });

  it("将浏览器测试失败码传给调用方，不把失败包装成成功", () => {
    const test = fixture();
    expect(test.run([], { FAKE_RUN_CODE: "19" }).status).toBe(19);
  });

  it("只在显式指定后挂载额外产物目录，支持带空格的路径", () => {
    const test = fixture();
    const artifacts = join(test.root, "separate artifacts");
    mkdirSync(artifacts);
    expect(
      test.run([`--output=${artifacts}/results`], { E2E_ARTIFACTS_DIR: artifacts }).status,
    ).toBe(0);
    expect(values(test.args(), "--volume", "-v")).toContain(`${artifacts}:${artifacts}`);
  });

  it("保留可选首页探测及其主动截图所需的变量", () => {
    const test = fixture();
    expect(
      test.run([], {
        SAO_HOME_STATE_URL: "http://127.0.0.1:13260",
        SAO_HOME_FAULT_FILE: `${test.root}/fault.json`,
        SAO_HOME_EVIDENCE_DIR: `${test.root}/evidence`,
      }).status,
    ).toBe(0);
    const env = values(test.args(), "--env", "-e");
    expect(env).toContain("SAO_HOME_STATE_URL");
    expect(env).toContain("SAO_HOME_FAULT_FILE");
    expect(env).toContain("SAO_HOME_EVIDENCE_DIR");
  });

  it("拒绝在非Linux宿主上把结果冒充规范环境", () => {
    const test = fixture();
    expect(test.run([], { FAKE_SYSTEM: "Darwin" }).status).toBe(2);
    expect(existsSync(test.record)).toBe(false);
  });
});
