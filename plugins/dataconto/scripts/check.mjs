#!/usr/bin/env node
/**
 * Dataconto Check: finds your projects, measures each one's code and commit history, and writes a report you open in
 * your browser.
 *
 * - Reads only. It changes no project file, needs no packages and makes no network requests.
 * - Prints totals only. Project names and folders go into the report file and a small cache beside it, because
 *   whatever a coding agent reads in its terminal can be sent to its AI provider.
 *
 * Usage: node check.mjs [--add <folder>]... [--home <folder>] [--out <report.html>] [--only-added]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measure, named, projectList, sessionFolders, totals, withoutCopies } from "./projects.mjs";
import { reportHtml } from "./report.mjs";

export function readArgs(argv) {
  const many = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]] : []));
  const one = (name, fallback) => many(name).at(-1) ?? fallback;
  return {
    home: path.resolve(one("--home", os.homedir())),
    out: path.resolve(one("--out", path.join(os.homedir(), "dataconto-check.html"))),
    added: many("--add"),
    onlyAdded: argv.includes("--only-added"),
  };
}

/** Where the last run's projects are kept, so Prepare and the next run don't start over. It stays on this computer. */
export const cacheFile = (home = os.homedir()) => path.join(home, ".dataconto", "check.json");
export function readCache(home) {
  try { return JSON.parse(fs.readFileSync(cacheFile(home), "utf8")); } catch { return null; }
}

export async function check({ home, added = [], onlyAdded = false }, progress = () => {}) {
  // A folder added once stays in later runs.
  const kept = [...new Set([...(readCache(home)?.added ?? []), ...added.map((a) => path.resolve(a))])];
  const list = projectList(onlyAdded ? [] : await sessionFolders(home), kept);
  const projects = list.map((p, i) => { progress(i + 1, list.length); return measure(p); });
  return { checkedAt: Date.now(), added: kept, projects: named(withoutCopies(projects)) };
}

const isRun = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isRun) {
  if (spawnSync("git", ["--version"]).status !== 0) {
    console.log(JSON.stringify({ error: "git-missing" }));
    process.exit(1);
  }
  const args = readArgs(process.argv.slice(2));
  const result = await check(args, (i, n) => process.stderr.write(`Measuring project ${i} of ${n}\n`));
  const summary = totals(result.projects);
  if (result.projects.length) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, reportHtml(result.projects));
    fs.mkdirSync(path.dirname(cacheFile(args.home)), { recursive: true });
    fs.writeFileSync(cacheFile(args.home), JSON.stringify(result));
  }
  console.log(JSON.stringify({ ...summary, report: result.projects.length ? args.out : null }, null, 2));
}
