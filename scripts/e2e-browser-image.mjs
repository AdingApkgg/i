#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { arch, homedir, platform, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const recipePaths = [
  ".github/ci/playwright-image.txt",
  ".github/ci/browser/Dockerfile",
  ".github/ci/browser/fonts.lock.json",
  ".github/ci/browser/99-test-noto.conf",
];
const assetNames = [
  "NotoSans-VF.ttf",
  "NotoSansSC-VF.ttf",
  "NotoSans-OFL.txt",
  "NotoSansSC-OFL.txt",
  "NotoSans-METADATA.pb",
  "NotoSansSC-METADATA.pb",
];
const progress = (message) => console.error(`e2e-browser-image: ${message}`);
function fail(message, exitCode = 2) {
  throw Object.assign(new Error(message), { exitCode });
}

function run(command, args, timeout) {
  progress(`${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: ["ignore", 2, 2], timeout });
  if (result.error) fail(`${command}: ${result.error.message}`);
  if (result.status !== 0)
    fail(`${command} failed (${result.signal || result.status})`, result.status || 2);
}

function inspect(tag, recipeHash, version) {
  const hint = `Run node scripts/e2e-browser-image.mjs prepare to prepare ${tag}.`;
  const result = spawnSync("docker", ["image", "inspect", tag], {
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) fail(`Local image unavailable. ${hint}`);
  let images;
  try {
    images = JSON.parse(result.stdout);
  } catch {
    fail(`Invalid image inspect JSON. ${hint}`);
  }
  const image = Array.isArray(images) && images.length === 1 ? images[0] : undefined;
  if (
    image?.Os !== "linux" ||
    image.Architecture !== "amd64" ||
    typeof image.Id !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(image.Id) ||
    image.Config?.Labels?.["cc.saop.e2e.recipe"] !== recipeHash ||
    image.Config?.Labels?.["cc.saop.e2e.playwright"] !== version
  )
    fail(`Local image identity mismatch. ${hint}`);
  return image.Id;
}

function verify(path, asset) {
  const content = readFileSync(path);
  if (content.length !== asset.bytes) fail(`Font size/bytes mismatch: ${asset.file}`);
  if (createHash("sha256").update(content).digest("hex") !== asset.sha256) {
    fail(`Font SHA256 mismatch: ${asset.file}`);
  }
}

function main() {
  const command = process.argv[2];
  if (process.argv.length !== 3 || !["prepare", "resolve"].includes(command)) {
    fail("Usage: node scripts/e2e-browser-image.mjs prepare | resolve");
  }
  if (platform() !== "linux" || arch() !== "x64") fail("Linux x64 is required.");
  const inputs = recipePaths.map((path) => readFileSync(join(root, path)));
  const base = inputs[0].toString("utf8").trim();
  const pin =
    /^mcr\.microsoft\.com\/playwright:v([0-9]+\.[0-9]+\.[0-9]+)-noble@sha256:[0-9a-f]{64}$/.exec(
      base,
    );
  if (!pin) fail("Base pin must include a Playwright version and SHA256 digest (noble).");
  const version = pin[1];
  const app = JSON.parse(readFileSync(join(root, "apps/web/package.json"), "utf8"));
  const installed = JSON.parse(
    readFileSync(join(root, "apps/web/node_modules/@playwright/test/package.json"), "utf8"),
  );
  if (app.devDependencies?.["@playwright/test"] !== version || installed.version !== version) {
    fail(
      "Playwright versions must match exactly: devDependencies, installed package and base pin.",
    );
  }
  // 路径与base64内容配对编码，明确覆盖每个输入字节、顺序与边界。
  const recipeHash = createHash("sha256")
    .update(
      JSON.stringify(recipePaths.map((path, index) => [path, inputs[index].toString("base64")])),
    )
    .digest("hex");
  const tag = `i-e2e-browser:noto-${recipeHash}`;
  if (command === "resolve") {
    console.log(inspect(tag, recipeHash, version));
    return;
  }

  const lock = JSON.parse(inputs[2].toString("utf8"));
  if (
    !Array.isArray(lock.files) ||
    lock.files.length !== assetNames.length ||
    new Set(lock.files.map((asset) => asset?.file)).size !== assetNames.length ||
    lock.files.some(
      (asset) =>
        !asset ||
        !assetNames.includes(asset.file) ||
        !Number.isSafeInteger(asset.bytes) ||
        asset.bytes <= 0 ||
        !/^[0-9a-f]{64}$/.test(asset.sha256) ||
        typeof asset.url !== "string" ||
        !asset.url.startsWith("https://"),
    )
  )
    fail(
      "Invalid fonts.lock.json: six unique assets with pinned URL, bytes and SHA256 are required.",
    );

  // 只读显式环境，不导入仓库.env；这是独立CLI，不是使用Turbo缓存的任务。
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: 独立CLI的显式缓存目录选项。
  const cache = process.env.E2E_FONT_CACHE || join(homedir(), ".cache/i-e2e-fonts");
  mkdirSync(cache, { recursive: true });
  const context = mkdtempSync(join(tmpdir(), "i-e2e-browser-image-"));
  try {
    run("docker", ["pull", "--platform", "linux/amd64", base], 600_000);
    mkdirSync(join(context, "assets"));
    for (const asset of lock.files) {
      const cached = join(cache, `${asset.sha256}-${asset.file}`);
      const target = join(context, "assets", asset.file);
      // 仅ENOENT视为缓存未命中；损坏或不可读的缓存不能静默删除、重下。
      try {
        verify(cached, asset);
        progress(`verified cache: ${asset.file}`);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        run(
          "curl",
          [
            "--fail",
            "--location",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--connect-timeout",
            "15",
            "--max-time",
            "120",
            "--output",
            target,
            asset.url,
          ],
          125_000,
        );
        verify(target, asset);
        try {
          copyFileSync(target, cached, constants.COPYFILE_EXCL);
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
          verify(cached, asset);
        }
      }
      copyFileSync(cached, target);
      verify(target, asset);
    }
    writeFileSync(join(context, "Dockerfile"), inputs[1]);
    writeFileSync(join(context, "99-test-noto.conf"), inputs[3]);
    // 预期校验值来自锁文件，不能从本轮下载结果重新计算充当锁定。
    writeFileSync(
      join(context, "SHA256SUMS"),
      lock.files.map((asset) => `${asset.sha256}  ${asset.file}\n`).join(""),
    );
    run(
      "docker",
      [
        "build",
        "--platform",
        "linux/amd64",
        "--pull=false",
        "--network=none",
        "--build-arg",
        `BASE_IMAGE=${base}`,
        "--build-arg",
        `RECIPE_HASH=${recipeHash}`,
        "--build-arg",
        `PLAYWRIGHT_VERSION=${version}`,
        "--label",
        `cc.saop.e2e.recipe=${recipeHash}`,
        "--label",
        `cc.saop.e2e.playwright=${version}`,
        "--tag",
        tag,
        context,
      ],
      600_000,
    );
    console.log(inspect(tag, recipeHash, version));
  } finally {
    rmSync(context, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  progress(error.message);
  process.exitCode = error.exitCode || 2;
}
