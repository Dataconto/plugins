/**
 * Counts the tokens in a project the way pre.dev's public script does (https://api.pre.dev/api/code-licensing/estimate.mjs),
 * which is the counter behind Pangea's published rates. Source is every counted file in the latest commit. History is
 * every earlier version of every counted file that a branch or tag still reaches.
 *
 * Reads with git and the file system only. Changes nothing and makes no network requests.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const RATE_SOURCE = 100; // USD per 1M source tokens
export const RATE_HISTORY = 40; // USD per 1M history tokens
export const TEXT_TO_CODE_MULTIPLIER = 10;
export const MINIFIED_LINE_BYTES = 102400;
export const PATH_HISTORY_BUDGET = 104857600;
const MAX_BUFFER = 536870912;
const BATCH_BYTES = 67108864;
const MAX_FOLDER_FILES = 200000;

export const CODE_EXTENSIONS = new Set([".js",".jsx",".ts",".tsx",".mjs",".cjs",".py",".rs",".sol",".go",".java",".kt",".kts",".swift",".m",".mm",".c",".h",".cpp",".cc",".hpp",".cs",".rb",".php",".scala",".dart",".lua",".r",".jl",".clj",".ex",".exs",".erl",".hs",".fs",".pl",".coffee",".elm",".gd",".vy",".cairo",".move",".vb",".bas",".cls",".frm",".cbl",".cob",".cpy",".cblle",".rpg",".rpgle",".sqlrpgle",".clp",".clle",".pas",".dpr",".dpk",".lpr",".pm",".cgi",".jcl",".proc",".f",".for",".ftn",".f77",".f90",".f95",".f03",".f08",".sh",".bash",".zsh",".ps1",".sql",".graphql",".gql",".proto",".bat",".cmd",".tf",".tfvars",".hcl",".prisma",".ejs",".erb",".css",".scss",".sass",".less",".vue",".svelte",".gradle",".cmake",".qml"]);
export const TEXT_EXTENSIONS = new Set([".html",".htm",".yaml",".yml",".toml",".md",".rst",".xml",".plist",".pbxproj",".storyboard",".xib",".json",".mdx",".ini",".conf",".properties"]);
export const SKIP_DIRS = new Set(["node_modules","Pods","Carthage",".gradle","vendor","bower_components","dist","build","out",".next",".nuxt",".turbo",".parcel-cache","target","DerivedData","xcuserdata","__pycache__",".cache",".git","il2cppOutput","Il2CppOutputProject","DerivedDataCache",".dart_tool","coverage",".nyc_output","htmlcov",".venv","venv","virtualenv",".tox",".eggs",".hypothesis",".serverless",".vercel",".netlify",".terraform"]);
export const SKIP_PATH = /(?:^|\/)(?:[^/]*_BurstDebugInformation_DoNotShip|[^/]*_BackUpThisFolder_ButDontShipItWithYourGame|Library\/(?:PackageCache|Bee|ScriptAssemblies|Artifacts|BurstCache|il2cpp_[^/]*)|Intermediate\/(?:Build|ProjectFiles|ShaderAutogen))\//;
export const BUNDLE_NAME = /(?:\.(?:min|chunk)|\.(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{8,32}|-(?=[\w-]{0,7}[0-9])(?=[\w-]{0,7}[A-Z])[\w-]{8})\.(?:js|mjs|cjs|css)$/;

/** "code", "text" or null when the path isn't counted. */
export function classOf(file) {
  if (file.split("/").some((part) => SKIP_DIRS.has(part)) || SKIP_PATH.test(file)) return null;
  const name = (file.split("/").pop() || "").toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot === -1 ? "" : name.slice(dot);
  return CODE_EXTENSIONS.has(ext) ? "code" : TEXT_EXTENSIONS.has(ext) ? "text" : null;
}

function longLine(buf, start, end) {
  for (let from = start; from < end; ) {
    let nl = buf.indexOf(10, from);
    if (nl === -1 || nl > end) nl = end;
    if (nl - from >= MINIFIED_LINE_BYTES) return true;
    from = nl + 1;
  }
  return false;
}

export function git(repo, args, options = {}) {
  // GIT_NO_LAZY_FETCH: a repository cloned without its files stays that way. Git would otherwise download them to answer.
  const res = spawnSync("git", ["-C", repo, ...args], { maxBuffer: MAX_BUFFER, encoding: "utf8", timeout: 300000, windowsHide: true, env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" }, ...options });
  if (res.error) throw new Error(`git ${args[0]} failed: ${res.error.message}`);
  if (res.status !== 0) throw new Error(`git ${args[0]} exited ${res.status}: ${String(res.stderr || "").trim().slice(0, 200)}`);
  return res.stdout;
}

/** Ids of the large files that hold a line of 100 KB or more, which marks a minified file. */
function minifiedBlobs(repo, blobs) {
  const hits = new Set();
  const todo = blobs.filter((b) => b.size >= MINIFIED_LINE_BYTES);
  for (let i = 0; i < todo.length; ) {
    const batch = [];
    let bytes = 0;
    while (i < todo.length && (!batch.length || bytes + todo[i].size <= BATCH_BYTES)) { batch.push(todo[i].sha); bytes += todo[i].size; i++; }
    const out = git(repo, ["cat-file", "--batch"], { input: Buffer.from(batch.join("\n") + "\n"), encoding: "buffer", maxBuffer: bytes + batch.length * 160 + 4096, timeout: 600000 });
    for (let at = 0; at < out.length; ) {
      const nl = out.indexOf(10, at);
      if (nl === -1) break;
      const head = out.toString("latin1", at, nl).split(" ");
      at = nl + 1;
      if (head.length !== 3) continue;
      const size = parseInt(head[2], 10);
      if (!Number.isFinite(size)) break;
      if (head[1] === "blob" && longLine(out, at, at + size)) hits.add(head[0]);
      at += size + 1;
    }
  }
  return hits;
}

/**
 * Bytes that count, by class. A file of 100 KB or more counts only when no line in it is that long, which means reading
 * it. Each path counts up to `budget`, and docs and data count up to 10 times the code, so a file is read only while its
 * answer can still change the total. The result is the same as reading every one.
 */
function charge(repo, blobs, budget = Infinity) {
  const paths = new Map();
  for (const b of blobs) {
    if (BUNDLE_NAME.test(b.file)) continue;
    let p = paths.get(b.file);
    if (!p) paths.set(b.file, (p = { cls: b.cls, sure: 0, big: [] }));
    if (b.size >= MINIFIED_LINE_BYTES) p.big.push(b);
    else p.sure += b.size;
  }
  const total = (cls) => { let n = 0; for (const p of paths.values()) if (p.cls === cls) n += Math.min(p.sure, budget); return n; };
  const settle = (cls, enough) => {
    while (total(cls) < enough) {
      const batch = [];
      for (const p of paths.values()) {
        if (p.cls !== cls) continue;
        for (let need = budget - p.sure; p.big.length && need > 0; ) { const b = p.big.pop(); batch.push([p, b]); need -= b.size; }
      }
      if (!batch.length) return;
      const minified = minifiedBlobs(repo, batch.map(([, b]) => b));
      for (const [p, b] of batch) if (!minified.has(b.sha)) p.sure += b.size;
    }
  };
  settle("code", Infinity);
  const code = total("code");
  settle("text", code * TEXT_TO_CODE_MULTIPLIER);
  return { code, text: total("text") };
}

function sourceBytes(repo) {
  const shas = new Set();
  const counted = [];
  let out = "";
  try { out = git(repo, ["ls-tree", "-r", "-l", "-z", "HEAD"]); } catch (e) {
    if (!/not a valid object name|unknown revision|bad revision|ambiguous argument/i.test(e.message)) throw e;
  }
  for (const rec of out.split("\0")) {
    const tab = rec.indexOf("\t");
    if (tab === -1) continue;
    const meta = rec.slice(0, tab).trim().split(/\s+/);
    const size = parseInt(meta[3], 10);
    if (meta.length < 4 || meta[1] !== "blob" || !Number.isFinite(size)) continue;
    shas.add(meta[2]);
    const file = rec.slice(tab + 1);
    const cls = classOf(file);
    if (cls) counted.push({ sha: meta[2], file, size, cls });
  }
  return { ...charge(repo, counted), shas };
}

function historyBytes(repo, headShas) {
  const fileOf = new Map();
  for (const line of git(repo, ["rev-list", "--all", "--objects"]).split("\n")) {
    const sp = line.indexOf(" ");
    if (sp === -1) continue;
    const sha = line.slice(0, sp);
    if (line.length > sp + 1 && !fileOf.has(sha)) fileOf.set(sha, line.slice(sp + 1));
  }
  if (!fileOf.size) return { code: 0, text: 0 };
  const counted = [];
  for (const line of git(repo, ["cat-file", "--batch-check"], { input: [...fileOf.keys()].join("\n") + "\n" }).split("\n")) {
    const f = line.split(/\s+/);
    if (f.length < 3 || f[1] !== "blob" || headShas.has(f[0])) continue;
    const file = fileOf.get(f[0]) || "";
    const size = parseInt(f[2], 10);
    const cls = classOf(file);
    if (cls && Number.isFinite(size)) counted.push({ sha: f[0], file, size, cls });
  }
  return charge(repo, counted, PATH_HISTORY_BUDGET);
}

const tokens = (bytes) => Math.floor(bytes / 4);
/** Docs, config and data count up to 10 times the code beside them. */
const clipped = ({ code, text }) => tokens(code + Math.min(text, code * TEXT_TO_CODE_MULTIPLIER));

/** Source and history tokens of a git repository. */
export function countRepo(repo) {
  const src = sourceBytes(repo);
  return { source: clipped(src), history: clipped(historyBytes(repo, src.shas)) };
}

/** Source tokens of a folder that has no commit history. */
export function countFolder(root) {
  const bytes = { code: 0, text: 0 };
  let seen = 0;
  const walk = (dir, rel) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (seen > MAX_FOLDER_FILES) throw new Error("too many files");
      const file = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), file); continue; }
      if (!e.isFile()) continue;
      seen++;
      const cls = classOf(file);
      if (!cls || BUNDLE_NAME.test(file)) continue;
      const full = path.join(dir, e.name);
      let size;
      try { size = fs.statSync(full).size; } catch { continue; }
      if (size >= MINIFIED_LINE_BYTES) {
        if (size > BATCH_BYTES) continue;
        try { const buf = fs.readFileSync(full); if (longLine(buf, 0, buf.length)) continue; } catch { continue; }
      }
      bytes[cls] += size;
    }
  };
  walk(root, "");
  return { source: clipped(bytes), history: 0 };
}

export const valueUsd = (source, history) => (source / 1e6) * RATE_SOURCE + (history / 1e6) * RATE_HISTORY;
