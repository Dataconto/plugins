---
description: See what the private code on this computer could earn from AI labs. Finds the user's projects, measures each one's code and commit history locally and writes a report with an estimate for each. Use when the user runs /dataconto:check or asks what their code could earn from AI labs.
allowed-tools: Bash(node:*)
---

# Dataconto Check

Check measures the user's projects on their computer and writes a report they open in their browser. You see totals. Project names, folders and files stay out of this conversation.

## Rules

- Run only the command below. Don't list, open or search the user's project folders or session folders for this.
- Don't open or read the report file or `~/.dataconto/check.json`. They hold project names.
- Say only what the script printed. Add no figure, estimate or company name of your own.
- If the user gave a folder with the command (`$ARGUMENTS`), pass it with `--add`.

## Steps

1. Before running anything, say this and wait for a yes:

   > This finds your projects from the folders your Claude Code and Codex sessions ran in. It then measures each project's code and commit history on this computer. Project names go in your report, and I see the totals. Run it?

2. Run the check. It can take a few minutes when a project has a long history.

   ```
   node "${CLAUDE_SKILL_DIR}/../../scripts/check.mjs"
   ```

   To add a folder the user named: `node "${CLAUDE_SKILL_DIR}/../../scripts/check.mjs" --add "<folder>"`. Use `--add` once per folder.

3. The script prints JSON with `projects`, `withCommitHistory`, `firstCommitYear`, `commits`, `couldNotMeasure` and `report`. Answer from it:

   - **A report was written.** Say: "Your report is ready. It has {projects} projects, with commits going back to {firstCommitYear}. Open it in your browser and mark who owns each project:" then the `report` path on its own line. Use "1 project" for one. Leave the commits part out when `firstCommitYear` is null. If `couldNotMeasure` is above zero, add: "{couldNotMeasure} of them couldn't be measured."
   - **`projects` is 0.** Say: "No projects found on this computer. Check looks in the folders where you used Claude Code or Codex. Name a folder and I'll add it."
   - **`node` isn't found.** Say: "Check needs Node.js to run here. The worth calculator estimates your code in your browser: https://dataconto.com/code/worth-calculator"
   - **The output has `"error": "git-missing"`.** Say: "Check needs git to read commit history. The worth calculator estimates your code in your browser: https://dataconto.com/code/worth-calculator"

4. Stop there. The report shows the estimate and the next step. If the user later asks what AI companies will want to know before they look at the code, tell them `/dataconto:prepare` gets those answers ready.
