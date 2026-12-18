#!/usr/bin/env node
// ============================================================
// 网站版本号：大版本.小版本（例如 2.8）
//   小版本 = N.0 那天之后，有几天「改动过网站本身」：同一天提交多少次都只加一。
//   只改 ignore 里路径的提交（文章、更新日志等）不算，合并提交不算。date = 最后一次改动网站本身的日期。
//   页面上的版本号都从 version.json 读（见各仓库 AGENTS.md「版本号」）。
//
// 数字由 git 历史算出，存在 version.json 里。每次提交时 .githooks/pre-commit
// 自动运行本脚本并把 version.json 一起提交，所以不用手动改。
//
//   node scripts/version.mjs            显示当前版本
//   node scripts/version.mjs --major    开新大版本：下一次提交就是 N.0
//   node scripts/version.mjs --sync     按历史重算（合并冲突、amend 之后用）
//   node scripts/version.mjs --install  启用钩子（npm install 时自动运行）
//   node scripts/version.mjs --hook     由 pre-commit 钩子调用
//
// 这份脚本在 Home、Blog、X-UI 三个仓库里是同一份，改的时候三处一起改。
// ============================================================

import { execFileSync } from "node:child_process";
import fs from "node:fs";

const FILE = "version.json";
const NOTE = "自动维护：每次提交由 .githooks/pre-commit 更新 version，不要手改；开新大版本运行 npm run release:major。";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };

function load(text) {
  const data = JSON.parse(text);
  if (!Number.isInteger(data.major) || typeof data.after !== "string") throw new Error(`${FILE} 缺少 major 或 after`);
  return { major: data.major, date: data.date, after: data.after, ignore: Array.isArray(data.ignore) ? data.ignore : [] };
}

function serialize({ major, minor, date, after, ignore }) {
  return JSON.stringify({ version: `${major}.${minor}`, date, major, after, ignore, 说明: NOTE }, null, 2) + "\n";
}

// version.json 自己也不算：它跟着别的改动变
const spec = ignore => [".", ...[FILE, ...ignore].map(p => `:(exclude)${p}`)];
const today = () => new Date().toLocaleDateString("sv-SE");   // 本机时区的 YYYY-MM-DD

// N.0 那天之后，哪几天改动过网站本身；pending = 这次提交本身也算一次改动。
// after 的下一个提交就是 N.0（它可能只改了 version.json），还没有就是 0 天
function countDays(after, ignore, pending) {
  const release = git("rev-list", "--topo-order", "--reverse", `${after}..HEAD`).split("\n")[0];
  if (!release) return 0;
  const days = (...args) => git("log", "--date=format-local:%Y-%m-%d", "--format=%cd", ...args).split("\n").filter(Boolean);
  const changed = new Set(days("--no-merges", "--full-history", `${release}..HEAD`, "--", ...spec(ignore)));
  if (pending) changed.add(today());
  changed.delete(days("-1", release)[0]);
  return changed.size;
}

// after..HEAD 之间最后一次改动网站本身的日期
function lastChange(after, ignore) {
  return git("log", "-1", "--no-merges", "--full-history", "--date=format-local:%Y-%m-%d", "--format=%cd", `${after}..HEAD`, "--", ...spec(ignore)) || null;
}

// 这次要提交的改动里，有没有 ignore 之外的文件
function stagedChangesSite(ignore) {
  return git("diff", "--cached", "--name-only", "--no-renames", "-z").split("\0").filter(Boolean)
    .some(f => f !== FILE && !ignore.some(p => f === p || f.startsWith(p)));
}

function headMajor() {
  const text = tryGit("show", `HEAD:${FILE}`);
  return text ? load(text).major : null;
}

// 算出版本；pending = 这次提交本身算不算一次改动
function compute(config, pending) {
  const head = headMajor();
  if (head !== null && config.major > head) {
    // 新大版本：after 记成当前 HEAD，这次提交就是 N.0
    return { ...config, minor: 0, date: pending ? today() : config.date ?? today(), after: pending ? git("rev-parse", "HEAD") : config.after };
  }
  const minor = countDays(config.after, config.ignore, pending);
  return { ...config, minor, date: pending ? today() : lastChange(config.after, config.ignore) ?? config.date ?? today() };
}

const mode = process.argv[2] || "";
const root = tryGit("rev-parse", "--show-toplevel");

if (mode === "--install") {
  // npm install 时运行：不在 git 仓库里（例如云端构建）就什么都不做，绝不让安装失败
  if (root) {
    try { git("-C", root, "config", "core.hooksPath", ".githooks"); } catch { /* 忽略 */ }
  }
  process.exit(0);
}

if (!root) {
  console.error("不在 git 仓库里");
  process.exit(1);
}
process.chdir(root);

if (mode === "--hook") {
  const stagedText = tryGit("show", `:${FILE}`);
  const config = load(stagedText ?? fs.readFileSync(FILE, "utf8"));
  const head = headMajor();
  const release = head !== null && config.major > head;
  const text = serialize(compute(config, release || stagedChangesSite(config.ignore)));
  // git() 去掉了末尾换行，比较时两边都按 LF、不带末尾换行
  if (stagedText === null || text.trim() !== stagedText.replace(/\r\n/g, "\n")) {
    fs.writeFileSync(FILE, text);
    git("add", FILE);
  }
} else if (mode === "--sync") {
  const text = serialize(compute(load(fs.readFileSync(FILE, "utf8")), false));
  fs.writeFileSync(FILE, text);
  console.log(JSON.parse(text).version);
} else if (mode === "--major") {
  const config = load(fs.readFileSync(FILE, "utf8"));
  const major = (headMajor() ?? config.major) + 1;
  fs.writeFileSync(FILE, serialize({ ...config, major, minor: 0, date: today() }));
  git("add", FILE);
  console.log(`下一次提交就是 ${major}.0`);
} else if (mode === "") {
  console.log(JSON.parse(fs.readFileSync(FILE, "utf8")).version);
} else {
  console.error(`未知参数：${mode}`);
  process.exit(1);
}
