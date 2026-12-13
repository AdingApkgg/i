import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const source = fileURLToPath(new URL("../../../..", import.meta.url));
const base = `mcr.microsoft.com/playwright:v1.65.0-noble@sha256:${"b".repeat(64)}`;
const imageId = `sha256:${"d".repeat(64)}`;
const names = [
  "NotoSans-VF.ttf",
  "NotoSansSC-VF.ttf",
  "NotoSans-OFL.txt",
  "NotoSansSC-OFL.txt",
  "NotoSans-METADATA.pb",
  "NotoSansSC-METADATA.pb",
];
const temporary: string[] = [];

afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function fixture(cached = false) {
  const root = mkdtempSync(join(tmpdir(), "i image test "));
  temporary.push(root);
  for (const path of [
    "scripts",
    ".github/ci/browser",
    "apps/web/node_modules/@playwright/test",
    "bin",
    "cache",
    "payload",
    "scratch",
  ])
    mkdirSync(join(root, path), { recursive: true });
  for (const path of [
    "scripts/e2e-browser-image.mjs",
    ".github/ci/browser/Dockerfile",
    ".github/ci/browser/fonts.lock.json",
    ".github/ci/browser/99-test-noto.conf",
  ]) {
    if (existsSync(join(source, path))) copyFileSync(join(source, path), join(root, path));
  }
  writeFileSync(join(root, ".github/ci/playwright-image.txt"), `${base}\n`);
  writeFileSync(
    join(root, "apps/web/package.json"),
    JSON.stringify({ devDependencies: { "@playwright/test": "1.65.0" } }),
  );
  writeFileSync(
    join(root, "apps/web/node_modules/@playwright/test/package.json"),
    '{"version":"1.65.0"}',
  );
  const files = names.map((file) => {
    const content = Buffer.from(`fixture ${file}\n`);
    const sha256 = createHash("sha256").update(content).digest("hex");
    writeFileSync(join(root, "payload", file), content);
    if (cached) writeFileSync(join(root, "cache", `${sha256}-${file}`), content);
    return { file, url: `https://fonts.invalid/${file}`, bytes: content.length, sha256 };
  });
  writeFileSync(join(root, ".github/ci/browser/fonts.lock.json"), JSON.stringify({ files }));
  // 镜像工具不得导入这份仓库环境文件。
  writeFileSync(join(root, ".env"), "E2E_FONT_CACHE=/must-not-read-repository-env\n");
  const record = join(root, "calls.jsonl");
  const snapshot = join(root, "build.json");
  // 只替换外部进程边界；哈希、缓存、校验、临时目录归属和退出码均运行真实脚本。
  writeFileSync(
    join(root, "bin/docker"),
    String.raw`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_RECORD, JSON.stringify({tool:'docker',args})+'\n');
if (args[0] === 'image' && args[1] === 'inspect') {
  if (process.env.FAKE_MISSING) process.exit(1);
  const tag = args[2];
  const image = {
    Id: 'sha256:'+'d'.repeat(64), Os: 'linux', Architecture: 'amd64',
    Config: {Labels: {'cc.saop.e2e.recipe': tag.split('noto-')[1], 'cc.saop.e2e.playwright': '1.65.0'}}
  };
  if (process.env.FAKE_BAD_RECIPE) image.Config.Labels['cc.saop.e2e.recipe'] = 'wrong';
  if (process.env.FAKE_BAD_VERSION) image.Config.Labels['cc.saop.e2e.playwright'] = '1.64.0';
  if (process.env.FAKE_BAD_OS) image.Os = 'windows';
  if (process.env.FAKE_BAD_ARCH) image.Architecture = 'arm64';
  if (process.env.FAKE_BAD_ID) image.Id = process.env.FAKE_BAD_ID === 'object' ? {toString:'invalid'} : process.env.FAKE_BAD_ID === 'newline' ? image.Id+'\n' : tag;
  console.log(process.env.FAKE_BAD_JSON ? '{}' : JSON.stringify([image]));
} else if (args[0] === 'build') {
  const context = args.at(-1);
  const assets = Object.fromEntries(fs.readdirSync(path.join(context,'assets')).map(name => [name, fs.readFileSync(path.join(context,'assets',name),'utf8')]));
  fs.writeFileSync(process.env.FAKE_SNAPSHOT,JSON.stringify({context, assets, sums:fs.readFileSync(path.join(context,'SHA256SUMS'),'utf8'), config:fs.readFileSync(path.join(context,'99-test-noto.conf'),'utf8'), dockerfile:fs.readFileSync(path.join(context,'Dockerfile'),'utf8')}));
  console.log('build progress must not pollute stdout');
  process.exit(Number(process.env.FAKE_BUILD_CODE || 0));
} else if (args[0] === 'pull') {
  console.log('pull progress must not pollute stdout');
  process.exit(Number(process.env.FAKE_PULL_CODE || 0));
} else process.exit(99);
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(root, "bin/curl"),
    String.raw`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_RECORD,JSON.stringify({tool:'curl',args,proxy:process.env.HTTPS_PROXY})+'\n');
const target = args[args.indexOf('--output')+1];
fs.copyFileSync(path.join(process.env.FAKE_PAYLOAD,new URL(args.at(-1)).pathname.split('/').at(-1)),target);
process.exit(Number(process.env.FAKE_CURL_CODE || 0));
`,
    { mode: 0o755 },
  );
  return {
    root,
    files,
    snapshot,
    run(command = "resolve", env: Record<string, string> = {}) {
      return spawnSync(process.execPath, [join(root, "scripts/e2e-browser-image.mjs"), command], {
        cwd: "/", // Paths belong to the copied script, not the caller's working directory.
        encoding: "utf8",
        timeout: 10_000,
        env: {
          ...process.env,
          PATH: `${join(root, "bin")}:${process.env.PATH}`,
          E2E_FONT_CACHE: join(root, "cache"),
          TMPDIR: join(root, "scratch"),
          HTTPS_PROXY: "http://configured-proxy.invalid:20172",
          FAKE_RECORD: record,
          FAKE_SNAPSHOT: snapshot,
          FAKE_PAYLOAD: join(root, "payload"),
          ...env,
        },
      });
    },
    calls(): { tool: string; args: string[]; proxy?: string }[] {
      return existsSync(record)
        ? readFileSync(record, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line))
        : [];
    },
  };
}

function values(args: string[], option: string) {
  return args.flatMap((arg, index) => {
    if (arg.startsWith(`${option}=`)) return [arg.slice(option.length + 1)];
    const value = args[index + 1];
    return arg === option && value !== undefined ? [value] : [];
  });
}

describe("Noto browser image identity and preparation", () => {
  it("resolves to an immutable ID using only local inspect (never pull, curl or build)", () => {
    const test = fixture();
    const result = test.run();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`${imageId}\n`);
    expect(test.calls()).toEqual([
      {
        tool: "docker",
        args: ["image", "inspect", expect.stringMatching(/^i-e2e-browser:noto-[a-f0-9]{64}$/)],
      },
    ]);
  });

  it.each([
    "FAKE_MISSING",
    "FAKE_BAD_RECIPE",
    "FAKE_BAD_VERSION",
    "FAKE_BAD_OS",
    "FAKE_BAD_ARCH",
    "FAKE_BAD_ID",
    "FAKE_BAD_JSON",
  ])("rejects missing or untrusted image identity: %s", (flag) => {
    const test = fixture();
    const result = test.run("resolve", { [flag]: "1" });
    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("prepare");
    expect(test.calls()).toHaveLength(1);
  });

  it.each(["object", "newline"])(
    "rejects malformed immutable ID (%s) with the prepare hint",
    (value) => {
      const test = fixture();
      const result = test.run("resolve", { FAKE_BAD_ID: value });
      expect(result.status, result.stderr).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("prepare");
    },
  );

  it.each([
    ["resolve", "platform", "darwin"],
    ["prepare", "platform", "darwin"],
    ["resolve", "arch", "arm64"],
    ["prepare", "arch", "arm64"],
  ])("rejects unsupported host before external work: %s/%s/%s", (command, property, value) => {
    const test = fixture();
    const preload = join(test.root, "host.cjs");
    writeFileSync(
      preload,
      `Object.defineProperty(process, ${JSON.stringify(property)}, { value: ${JSON.stringify(value)} });`,
    );
    const result = test.run(command, { NODE_OPTIONS: `--require="${preload}"` });
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("Linux x64");
    expect(test.calls()).toEqual([]);
  });

  it.each(["resolve", "prepare"])(
    "rejects installed version drift before Docker in %s",
    (command) => {
      const test = fixture();
      writeFileSync(
        join(test.root, "apps/web/node_modules/@playwright/test/package.json"),
        '{"version":"1.64.0"}',
      );
      const result = test.run(command);
      expect(result.status, result.stderr).toBe(2);
      expect(result.stderr).toMatch(/Playwright/i);
      expect(test.calls()).toEqual([]);
    },
  );

  it.each(["manifest", "pin"])("rejects an unpinned or mismatching %s before Docker", (kind) => {
    const test = fixture();
    if (kind === "manifest") {
      writeFileSync(
        join(test.root, "apps/web/package.json"),
        '{"devDependencies":{"@playwright/test":"^1.65.0"}}',
      );
    } else {
      writeFileSync(
        join(test.root, ".github/ci/playwright-image.txt"),
        "mcr.microsoft.com/playwright:v1.65.0-noble\n",
      );
    }
    expect(test.run().status).toBe(2);
    expect(test.calls()).toEqual([]);
  });

  it("changes the recipe identity for each recipe input, but not the caller's environment", () => {
    const test = fixture();
    expect(test.run().status).toBe(0);
    const original = test.calls().at(-1)?.args.at(-1);
    expect(test.run("resolve", { HTTPS_PROXY: "http://other.invalid" }).status).toBe(0);
    expect(test.calls().at(-1)?.args.at(-1)).toBe(original);
    for (const path of [
      ".github/ci/playwright-image.txt",
      ".github/ci/browser/Dockerfile",
      ".github/ci/browser/fonts.lock.json",
      ".github/ci/browser/99-test-noto.conf",
    ]) {
      const full = join(test.root, path);
      const before = readFileSync(full);
      // 用空白改变输入字节，同时保持四种文本格式合法。
      writeFileSync(full, Buffer.concat([before, Buffer.from("\n")]));
      expect(test.run().status).toBe(0);
      expect(test.calls().at(-1)?.args.at(-1)).not.toBe(original);
      writeFileSync(full, before);
    }
  });

  it.each(["cache", "payload"])(
    "rejects same-size SHA corruption in %s before build and preserves it",
    (location) => {
      const test = fixture(location === "cache");
      const file = test.files[0]!;
      const target = join(
        test.root,
        location,
        location === "cache" ? `${file.sha256}-${file.file}` : file.file,
      );
      const corrupt = Buffer.alloc(file.bytes, "x");
      writeFileSync(target, corrupt);
      const result = test.run("prepare");
      expect(result.status, result.stderr).toBe(2);
      expect(result.stderr).toMatch(/sha256/i);
      expect(test.calls().some((call) => call.args[0] === "build")).toBe(false);
      if (location === "cache")
        expect(test.calls().some((call) => call.tool === "curl")).toBe(false);
      expect(readFileSync(target)).toEqual(corrupt);
      expect(readdirSync(join(test.root, "scratch"))).toEqual([]);
    },
  );

  it.each([false, true])(
    "rejects a size mismatch even when its expected SHA matches (cache=%s)",
    (cached) => {
      const test = fixture(cached);
      test.files[0]!.bytes += 1;
      writeFileSync(
        join(test.root, ".github/ci/browser/fonts.lock.json"),
        JSON.stringify({ files: test.files }),
      );
      const result = test.run("prepare");
      expect(result.status, result.stderr).toBe(2);
      expect(result.stderr).toMatch(/size|bytes/i);
      expect(test.calls().some((call) => call.args[0] === "build")).toBe(false);
    },
  );

  it("builds from verified cache with pinned base, offline platform, labels and all licenses intact", () => {
    const test = fixture(true);
    const sentinel = join(test.root, "scratch", "not-owned");
    writeFileSync(sentinel, "keep");
    const result = test.run("prepare");
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(`${imageId}\n`);
    expect(test.calls().map((call) => call.args[0])).toEqual(["pull", "build", "image"]);
    expect(test.calls()[0]?.args).toEqual(["pull", "--platform", "linux/amd64", base]);
    const build = test.calls().find((call) => call.args[0] === "build")!.args;
    expect(values(build, "--platform")).toEqual(["linux/amd64"]);
    expect(values(build, "--pull")).toEqual(["false"]);
    expect(values(build, "--network")).toEqual(["none"]);
    const tag = values(build, "--tag")[0]!;
    const recipe = tag.slice("i-e2e-browser:noto-".length);
    expect(recipe).toMatch(/^[a-f0-9]{64}$/);
    expect(values(build, "--build-arg")).toEqual(
      expect.arrayContaining([
        `BASE_IMAGE=${base}`,
        `RECIPE_HASH=${recipe}`,
        "PLAYWRIGHT_VERSION=1.65.0",
      ]),
    );
    expect(values(build, "--label")).toEqual(
      expect.arrayContaining([`cc.saop.e2e.recipe=${recipe}`, "cc.saop.e2e.playwright=1.65.0"]),
    );
    const snapshot = JSON.parse(readFileSync(test.snapshot, "utf8"));
    expect(Object.keys(snapshot.assets).sort()).toEqual([...names].sort());
    for (const file of test.files) {
      expect(snapshot.assets[file.file]).toBe(`fixture ${file.file}\n`);
      expect(snapshot.sums).toContain(`${file.sha256}  ${file.file}\n`);
    }
    expect(snapshot.config).toBe(
      readFileSync(join(test.root, ".github/ci/browser/99-test-noto.conf"), "utf8"),
    );
    expect(snapshot.dockerfile).toBe(
      readFileSync(join(test.root, ".github/ci/browser/Dockerfile"), "utf8"),
    );
    expect(existsSync(snapshot.context)).toBe(false);
    expect(readFileSync(sentinel, "utf8")).toBe("keep");
  });

  it("downloads only pinned assets with timeouts and the existing proxy, then reuses verified cache", () => {
    const test = fixture();
    const result = test.run("prepare");
    expect(result.status, result.stderr).toBe(0);
    const downloads = test.calls().filter((call) => call.tool === "curl");
    expect(downloads).toHaveLength(6);
    for (const call of downloads) {
      expect(values(call.args, "--connect-timeout")).toEqual(["15"]);
      expect(values(call.args, "--max-time")).toEqual(["120"]);
      expect(call.proxy).toBe("http://configured-proxy.invalid:20172");
      expect(test.files.map((file) => file.url)).toContain(call.args.at(-1));
    }
    expect(test.run("prepare").status).toBe(0);
    expect(test.calls().filter((call) => call.tool === "curl")).toHaveLength(6);
  });

  it.each([
    ["FAKE_BUILD_CODE", "23"],
    ["FAKE_PULL_CODE", "17"],
    ["FAKE_CURL_CODE", "28"],
  ])("propagates external failure %s and cleans only its staging directory", (flag, code) => {
    const test = fixture(flag !== "FAKE_CURL_CODE");
    const result = test.run("prepare", { [flag]: code });
    expect(result.status, result.stderr).toBe(Number(code));
    expect(result.stdout).toBe("");
    expect(test.calls().some((call) => call.args[0] === "image")).toBe(false);
    expect(readdirSync(join(test.root, "scratch"))).toEqual([]);
  });

  it("rechecks the built image identity rather than trusting a successful build", () => {
    const test = fixture(true);
    const result = test.run("prepare", { FAKE_BAD_RECIPE: "1" });
    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("prepare");
    expect(test.calls().some((call) => call.args[0] === "build")).toBe(true);
  });
});
