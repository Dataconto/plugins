---
description: Get the user's answers ready before they apply to an AI company with their private code. Writes a local page that asks what git can't answer (what the project does, whether it was ever public, who wrote it, who holds the rights, how much AI tools wrote) and saves a summary the user sends themselves. Use when the user runs /dataconto:prepare.
allowed-tools: Bash(node:*)
---

# Dataconto Prepare

Prepare writes a page the user opens in their browser. They answer there, and the page saves a summary on their computer. It changes no project file, and nothing is sent anywhere.

## Rules

- Run only the command below. Don't list, open or search the user's project folders for this.
- Don't open or read the page, the saved summary or `~/.dataconto/check.json`. They hold project names and the user's answers.
- Don't ask the user the questions yourself. They answer on the page, so their answers stay out of this conversation.
- Don't change, clean up or rewrite anything in a project. AI companies ask for code as it is.

## Steps

1. Run it. It reuses the last Check from the past week, or measures the projects first, which can take a few minutes.

   ```
   node "${CLAUDE_SKILL_DIR}/../../scripts/prepare.mjs"
   ```

   To add a folder the user named: add `--add "<folder>"`. To measure again: add `--fresh`.

2. The script prints JSON with `projects` and `page`. Answer from it:

   - **A page was written.** Say: "Your page is ready. Pick the projects you'll show and answer the questions. It saves a summary on this computer, and you send it to each company yourself when you apply:" then the `page` path on its own line.
   - **`projects` is 0.** Say: "No projects found on this computer. Prepare looks in the folders where you used Claude Code or Codex. Name a folder and I'll add it."
   - **`node` isn't found.** Say: "Prepare needs Node.js to run here."
