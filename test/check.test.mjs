// node --test test/
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { check, readArgs } from "../plugins/dataconto/scripts/check.mjs";
import { classOf, countRepo, valueUsd } from "../plugins/dataconto/scripts/count.mjs";
import { commitFacts, projectList, repoOf, totals } from "../plugins/dataconto/scripts/projects.mjs";
import { prepareHtml } from "../plugins/dataconto/scripts/prepare.mjs";
import { reportHtml } from "../plugins/dataconto/scripts/report.mjs";

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `dataconto-${name}-`));
const noConfig = path.join(tmp("config"), "gitconfig");
fs.writeFileSync(noConfig, "");
const git = (dir, args, env = {}) => {
  const r = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: noConfig, GIT_CONFIG_NOSYSTEM: "1", ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
function commit(dir, file, text, { date, name = "Ada", email = "ada@example.com", message = "work" }) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
  git(dir, ["add", "-A"]);
  git(dir, ["-c", `user.name=${name}`, "-c", `user.email=${email}`, "commit", "-q", "-m", message], { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
}
function repo(name) {
  const dir = path.join(tmp("repos"), name);
  fs.mkdirSync(dir, { recursive: true });
  git(dir, ["init", "-q"]);
  return dir;
}
/** A home folder whose Claude Code and Codex sessions ran in the given folders. */
function home(claudeDirs, codexDirs = []) {
  const h = tmp("home");
  const put = (rel, data) => { const f = path.join(h, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  claudeDirs.forEach((cwd, i) => put(`.claude/projects/p${i}/s.jsonl`, JSON.stringify({ type: "summary" }) + "\n" + JSON.stringify({ type: "user", cwd, message: { content: "the secret prompt" } }) + "\n"));
  codexDirs.forEach((cwd, i) => put(`.codex/sessions/2026/12/0${i + 1}/s.jsonl`, JSON.stringify({ type: "session_meta", payload: { cwd } }) + "\n"));
  return h;
}

const old = repo("storefront-api");
commit(old, "src/app.ts", "export const a = 1;\n".repeat(40), { date: "2019-03-01T10:00:00Z" });
commit(old, "src/app.ts", "export const a = 2;\n".repeat(60), { date: "2021-03-01T10:00:00Z", name: "Ada L", email: "ada@example.com" });
commit(old, "src/app.ts", "export const a = 3;\n".repeat(80), { date: "2023-03-01T10:00:00Z", name: "Grace", email: "grace@example.com" });
commit(old, "README.md", "# Storefront\n", { date: "2026-03-01T10:00:00Z", name: "dependabot[bot]", email: "bot@example.com" });

const agent = repo("weekend-game");
commit(agent, "game.py", "print('hi')\n".repeat(30), { date: "2026-05-01T10:00:00Z", message: "add game\n\nCo-Authored-By: Claude <noreply@anthropic.com>" });
commit(agent, "game.py", "print('ho')\n".repeat(30), { date: "2026-05-02T10:00:00Z", message: "aider: fix" });
commit(agent, "game.py", "print('hey')\n".repeat(30), { date: "2026-05-03T10:00:00Z", message: "by hand, with Claude Monet in mind" });

test("commit facts count dates, people and AI tool marks", () => {
  assert.deepEqual(commitFacts(old), { commits: 4, people: 2, firstYear: 2019, lastYear: 2026, before: 75, ai: 0 });
  assert.deepEqual(commitFacts(agent), { commits: 3, people: 1, firstYear: 2026, lastYear: 2026, before: 0, ai: 67 });
});

test("the count follows the published rules", () => {
  const c = countRepo(old);
  // Source: 80 lines of 20 bytes, plus the README. History: the two earlier versions.
  assert.equal(c.source, Math.floor((80 * 20 + 13) / 4));
  assert.equal(c.history, Math.floor((40 * 20 + 60 * 20) / 4));
  assert.equal(valueUsd(1e6, 1e6), 140);
  assert.deepEqual(["src/a.ts", "docs/a.md", "node_modules/x/a.js", "a.png"].map(classOf), ["code", "text", null, null]);
});

test("a session folder leads to its repository, and a worktree to the main one", () => {
  const inside = path.join(old, "src");
  assert.equal(repoOf(inside), old);
  assert.equal(repoOf(path.join(old, ".claude", "worktrees", "x", "src")), old);
  assert.equal(repoOf(os.tmpdir()) === null || typeof repoOf(os.tmpdir()) === "string", true);
  assert.deepEqual(projectList([inside, old, path.join(old, "gone")]).map((p) => p.folder), [old]);
});

test("the check prints totals with no project name, and the report holds the names", async () => {
  const h = home([path.join(old, "src")], [agent, "/no/such/folder"]);
  const result = await check({ home: h });
  const printed = JSON.stringify(totals(result.projects));
  assert.deepEqual(totals(result.projects), { projects: 2, withCommitHistory: 2, firstCommitYear: 2019, commits: 7, couldNotMeasure: 0 });
  assert.ok(!/storefront|weekend|secret/.test(printed));
  const html = reportHtml(result.projects);
  assert.ok(html.includes("storefront-api") && html.includes("weekend-game") && !html.includes("secret prompt"));
  assert.ok(html.includes("default-src 'none'"));
  // The only address in the report is the form it links to.
  assert.deepEqual([...new Set(html.match(/https?:\/\/[^"'\\<\s]+/g))], ["https://dataconto.com"]);
});

test("an added folder without git is measured as code only, and stays for the next run", async () => {
  const h = home([]);
  const plain = path.join(tmp("plain"), "notes-app");
  fs.mkdirSync(path.join(plain, "node_modules", "x"), { recursive: true });
  fs.writeFileSync(path.join(plain, "main.go"), "x".repeat(400));
  fs.writeFileSync(path.join(plain, "node_modules", "x", "index.js"), "x".repeat(4000));
  const first = await check({ home: h, added: [plain] });
  assert.deepEqual(first.projects.map((p) => [p.name, p.commits, p.source, p.history, p.measured]), [["notes-app", 0, 100, 0, true]]);
  fs.mkdirSync(path.join(h, ".dataconto"), { recursive: true });
  fs.writeFileSync(path.join(h, ".dataconto", "check.json"), JSON.stringify(first));
  assert.equal((await check({ home: h })).projects.length, 1);
});

test("an empty computer gives zeros", async () => {
  const result = await check({ home: tmp("empty") });
  assert.deepEqual(totals(result.projects), { projects: 0, withCommitHistory: 0, firstCommitYear: null, commits: 0, couldNotMeasure: 0 });
});

test("a project name can't break out of either page", () => {
  const p = { name: "</script><script>alert(1)", folder: "/x", commits: 1, people: 1, firstYear: 2020, lastYear: 2020, before: 100, ai: 0, source: 10, history: 0, measured: true };
  for (const html of [reportHtml([p]), prepareHtml([p])]) assert.ok(!html.includes("</script><script>alert(1)"));
});

test("arguments", () => {
  const a = readArgs(["--add", "one", "--add", "two", "--only-added"]);
  assert.deepEqual([a.added, a.onlyAdded], [["one", "two"], true]);
});
