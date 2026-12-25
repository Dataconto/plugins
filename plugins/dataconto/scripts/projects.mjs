/**
 * Finds the projects on this computer and measures each one.
 *
 * Projects come from the folders your Claude Code and Codex sessions ran in, plus any folder you add. From a session
 * file this reads one thing: the folder it ran in. It reads no message. From git it reads dates, author names and
 * commit messages to count them, and keeps only the counts.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { countFolder, countRepo, git } from "./count.mjs";

const HEAD_BYTES = 1 << 20;
const SESSIONS_PER_FOLDER = 3;
const Y2025 = Date.UTC(2025, 0, 1) / 1000;

// ---------- where sessions ran ----------

/** The folder a session ran in, from the start of its file. */
async function folderOf(file) {
  let input = fs.createReadStream(file, { end: HEAD_BYTES - 1 });
  if (file.endsWith(".zst")) {
    if (!zlib.createZstdDecompress) { input.destroy(); return ""; }
    const raw = input;
    input = raw.pipe(zlib.createZstdDecompress());
    raw.on("error", (e) => input.destroy(e));
  }
  const parts = [];
  let size = 0;
  try {
    for await (const chunk of input) { parts.push(chunk); size += chunk.length; if (size >= HEAD_BYTES) break; }
  } catch { /* a cut-off or damaged file still gave us its start */ }
  const m = /"cwd"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(Buffer.concat(parts).toString("utf8"));
  if (!m) return "";
  try { return JSON.parse(`"${m[1]}"`); } catch { return ""; }
}

function files(root, test) {
  if (!fs.existsSync(root)) return [];
  try {
    return fs.readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && test.test(e.name))
      .map((e) => path.join(e.parentPath ?? e.path, e.name));
  } catch { return []; }
}

const newestFirst = (list) => list.map((f) => { try { return [f, fs.statSync(f).mtimeMs]; } catch { return [f, 0]; } }).sort((a, b) => b[1] - a[1]).map(([f]) => f);

export async function sessionFolders(home = os.homedir()) {
  const own = home === os.homedir();
  const claude = (own && process.env.CLAUDE_CONFIG_DIR) || path.join(home, ".claude");
  const codex = (own && process.env.CODEX_HOME) || path.join(home, ".codex");
  const projects = path.join(claude, "projects");
  const picked = [];
  let dirs = [];
  try { dirs = fs.readdirSync(projects, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { /* no Claude Code here */ }
  // Claude Code keeps one folder per place it ran, so a few sessions from each are enough.
  for (const d of dirs) {
    const dir = path.join(projects, d.name);
    let list = [];
    try { list = fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).map((n) => path.join(dir, n)); } catch { /* skip */ }
    picked.push(...newestFirst(list).slice(0, SESSIONS_PER_FOLDER));
  }
  for (const d of ["sessions", "archived_sessions"]) picked.push(...files(path.join(codex, d), /\.jsonl(\.zst)?$/));
  const found = new Set();
  for (let i = 0; i < picked.length; i += 16) {
    for (const cwd of await Promise.all(picked.slice(i, i + 16).map(folderOf))) if (cwd) found.add(cwd);
  }
  return [...found];
}

// ---------- which project a folder belongs to ----------

/** The git repository a folder is in, with worktrees folded into the main one. Null when it isn't in one. */
export function repoOf(folder) {
  let dir = path.resolve(folder.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, ""));
  for (;;) {
    const dotGit = path.join(dir, ".git");
    try {
      if (fs.statSync(dotGit).isDirectory()) return dir;
      const main = /gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees/.exec(fs.readFileSync(dotGit, "utf8"));
      return main ? path.normalize(main[1]) : dir;
    } catch { /* keep going up */ }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const key = (p) => (process.platform === "linux" ? p : p.toLowerCase());

/** Session folders and added folders as a list of projects: { folder, git }. */
export function projectList(sessionDirs, added = []) {
  const out = new Map();
  const put = (folder, isGit) => { if (!out.has(key(folder))) out.set(key(folder), { folder, git: isGit }); };
  for (const dir of sessionDirs) {
    const repo = isDir(dir) ? repoOf(dir) : null;
    if (repo) put(repo, true);
  }
  for (const raw of added) {
    const dir = path.resolve(raw);
    if (!isDir(dir)) continue;
    const repo = repoOf(dir);
    if (repo) { put(repo, true); continue; }
    let inside = [];
    try { inside = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => path.join(dir, e.name)).filter((c) => repoOf(c) === c); } catch { /* skip */ }
    if (inside.length) for (const c of inside) put(c, true);
    else put(dir, false);
  }
  return [...out.values()];
}

// ---------- measuring ----------

// A person can be called Claude, Jules or Devin, so a name alone never marks a tool: the address has to be a tool's own, or
// the name has to be one only a tool uses ("Claude Code", "Devin AI", "copilot-swe-agent[bot]").
const TOOL = "claude|anthropic|copilot|cursor|cursoragent|codex|openai|chatgpt|devin|aider|gemini|jules|windsurf|codeium|openhands|sweep|amazon q|tabnine|replit agent|lovable|bolt\\.new|v0";
const TOOL_EMAIL = /@anthropic\.com$|^cursoragent@|@cursor\.(com|sh)$|devin-ai-integration|@devin\.ai$|\+copilot@users\.noreply\.github\.com$|copilot-swe-agent|@openai\.com$|^codex@|aider|google-labs-jules|@codeium\.com$|@windsurf\.com$|openhands|@all-hands\.dev$|sweep-ai|amazon-q|@tabnine\.com$|@replit\.com$|@lovable\.dev$|@bolt\.new$|@v0\.(dev|app)$/i;
const TOOL_NAME = new RegExp(`^(claude (code|opus|sonnet|haiku|fable|\\d)[\\w .()-]*|devin ai|cursor ?agent|(github )?copilot|(openai )?codex|chatgpt|gemini( cli| code assist)?|windsurf|codeium|openhands|sweep ai|amazon q( developer)?|tabnine|replit agent|lovable|bolt\\.new|v0)$|\\(aider\\)$|\\b(${TOOL})\\b.*\\[bot\\]`, "i");
const isTool = (name, email) => TOOL_EMAIL.test(email.trim()) || TOOL_NAME.test(name.trim());
const CO_AUTHOR = /^co-authored-by:\s*([^<\n]*?)\s*<([^>\n]*)>/gim;
const coAuthoredByTool = (body) => [...body.matchAll(CO_AUTHOR)].some((m) => isTool(m[1], m[2]));
const AI_BODY = /generated (with|by) \[?(claude|codex|cursor|copilot|aider|gemini|devin)|^aider: |\u{1F916} generated/imu;
const BOT = /\[bot\]|dependabot|renovate|github-actions|greenkeeper|snyk-bot|semantic-release/i;

/** Dates, people and AI tool marks from the commits on every branch and tag. Counts only: nothing here is kept as text. */
export function commitFacts(repo) {
  const out = git(repo, ["log", "--all", "--no-merges", "--format=%x1e%at%x1f%aE%x1f%aN%x1f%B"]);
  let commits = 0, before = 0, ai = 0, first = Infinity, last = 0;
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const join = (a, b) => { for (const x of [a, b]) if (!parent.has(x)) parent.set(x, x); parent.set(find(a), find(b)); };
  for (const rec of out.split("\x1e")) {
    const [at, email = "", name = "", body = ""] = rec.split("\x1f");
    const t = Number(at);
    if (!at || !Number.isFinite(t)) continue;
    commits++;
    // A commit dated before git existed has a broken clock, so it sets no first year.
    if (t > 1104537600) { first = Math.min(first, t); last = Math.max(last, t); }
    if (t < Y2025) before++;
    const who = `${name} <${email}>`;
    const byTool = isTool(name, email);
    if (byTool || coAuthoredByTool(body) || AI_BODY.test(body)) ai++;
    // One person with two addresses, or two names on one address, counts once.
    if (!byTool && !BOT.test(who)) join(`e:${email.toLowerCase()}`, `n:${name.trim().toLowerCase()}`);
  }
  const people = new Set([...parent.keys()].map(find)).size;
  const year = (t) => (Number.isFinite(t) && t ? new Date(t * 1000).getUTCFullYear() : null);
  const pct = (n) => (commits ? Math.round((n / commits) * 100) : 0);
  return { commits, people, firstYear: year(first), lastYear: year(last), before: pct(before), ai: pct(ai) };
}

/** The first commits and the checked-out commit of a repository. Two copies of one repository share them. */
function ends(folder) {
  try { return { roots: git(folder, ["rev-list", "--max-parents=0", "--all"]).split("\n").filter(Boolean).sort().join(" "), head: git(folder, ["rev-parse", "--verify", "-q", "HEAD"]).trim() }; } catch { return null; }
}
const holds = (folder, sha) => { try { git(folder, ["cat-file", "-e", `${sha}^{commit}`]); return true; } catch { return false; } };

/** Leaves out a second copy of a repository, so its code is counted and priced once. The copy with more commits stays. */
export function withoutCopies(projects) {
  const kept = [];
  const seen = new Map();
  for (const p of projects.slice().sort((a, b) => b.commits - a.commits)) {
    const e = p.commits ? ends(p.folder) : null;
    if (e?.roots && e.head && (seen.get(e.roots) ?? []).some((folder) => holds(folder, e.head))) continue;
    if (e?.roots) seen.set(e.roots, [...(seen.get(e.roots) ?? []), p.folder]);
    kept.push(p);
  }
  return projects.filter((p) => kept.includes(p));
}

/** One project's numbers. `measured` is false when git or the disk gave an error, and the row then shows no estimate. */
export function measure({ folder, git: isGit }) {
  const p = { folder, commits: 0, people: 0, firstYear: null, lastYear: null, before: 0, ai: 0, source: 0, history: 0, measured: true };
  try {
    if (isGit) Object.assign(p, commitFacts(folder));
    Object.assign(p, isGit && p.commits ? countRepo(folder) : countFolder(folder));
  } catch { p.measured = false; }
  return p;
}

/** Short names for the report. Two projects with the same folder name get the folder above it too. */
export function named(projects) {
  const base = (p, n) => p.folder.split(/[\\/]+/).filter(Boolean).slice(-n).join("/");
  const names = projects.map((p) => base(p, 1) || p.folder);
  const twice = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  return projects.map((p, i) => ({ ...p, name: twice.has(names[i]) ? base(p, 2) : names[i] }));
}

/** What the agent is shown: numbers only, never a project name or a folder. */
export function totals(projects) {
  const withHistory = projects.filter((p) => p.commits > 0);
  const years = withHistory.map((p) => p.firstYear).filter(Boolean);
  return {
    projects: projects.length,
    withCommitHistory: withHistory.length,
    firstCommitYear: years.length ? Math.min(...years) : null,
    commits: withHistory.reduce((n, p) => n + p.commits, 0),
    couldNotMeasure: projects.filter((p) => !p.measured).length,
  };
}
