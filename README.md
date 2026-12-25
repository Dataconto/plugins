# Dataconto plugin for Claude Code and Codex

See what your private code could earn from AI labs. AI labs license private code along with its commit history, and this plugin measures your projects on your computer and gives an estimate for each.

It has two commands:

- `/dataconto:check` finds your projects, measures each one's code and commit history, and writes a report with an estimate and a verdict for each project.
- `/dataconto:prepare` asks what git can't answer, such as who wrote the code and who holds the rights, and saves your answers as a summary you send yourself when you apply.

## Install it in Claude Code

```
/plugin marketplace add Dataconto/plugins
/plugin install dataconto@dataconto
```

Then run:

```
/dataconto:check
```

It needs git and Node.js 20 or newer. With no Node.js, the [worth calculator](https://dataconto.com/code/worth-calculator) estimates your code in your browser.

## Run it in Codex or another agent

Paste this prompt:

```
Clone https://github.com/Dataconto/plugins into a temporary folder and run:
node plugins/dataconto/scripts/check.mjs
Tell me only what it prints. Leave the report file it writes closed, because it holds my project names. I'll open it in my browser.
```

You can also run that command yourself, with no agent.

## What it reads, writes and sends

The check runs on your computer. Every script is in [plugins/dataconto/scripts](plugins/dataconto/scripts), with no dependencies, so you can read all of it before you run it.

| | Check | Prepare |
|---|---|---|
| Reads from session files | The folder each Claude Code or Codex session ran in. It reads no message | The same, when there is no Check from the past week |
| Reads from git | The size of each file in every commit, the content of files of 100 KB or more to test whether they are minified, and commit dates, author names and messages to count them | The same |
| Keeps | Counts for each project: commits, people, years, share from before 2025, share of commits that name an AI tool, and tokens | The same, and your answers |
| Writes | `dataconto-check.html` in your home folder and `.dataconto/check.json` beside it | `dataconto-prepare.html` in your home folder, and the summary where your browser saves it |
| Changes in your projects | Nothing | Nothing |
| Shows your coding agent | Totals: how many projects, how many commits and the first year | How many projects |
| Sends over the network | Nothing | Nothing |

Project names, folders and your answers stay in files on your computer. They are kept away from your coding agent because what an agent reads can go to its AI provider.

The report has one link, to the form on dataconto.com. The link holds totals for the projects that fit: how many, the first year, commits, the share from before 2025, the most people on one project and the estimate. They sit after the `#` in the address, where you can read them, and your browser keeps that part to itself. The form shows them, you can remove them there, and we receive them when you press Send.

## How a project gets its verdict

You choose who owns each project and tick the ones that were ever public. Git answers the rest.

| What the report sees | What it says |
|---|---|
| Yours, and most commits are from before 2025 | Possible fit |
| Yours, and most commits are from 2025 or later | Unclear fit |
| Yours, and most commits name an AI tool | Unlikely fit |
| Yours, and you tick that it was public at some point | Unlikely fit |
| A client's, an employer's or someone else's | Not yours to license |

A commit names an AI tool when a tool is its author or co-author, or its message carries a tool's mark. Commits don't always name the tool, so Prepare also asks.

## How the estimate is made

The estimate is tokens multiplied by Pangea's published rates: $100 per million tokens of code and $40 per million tokens of commit history. Tokens are counted the way pre.dev's public script counts them: code files in full, docs and data up to 10 times the code, and dependencies, build output and minified files left out. Two copies of one repository count once. The company that licenses your code sets the final price.

## Run the tests

```
node --test test/check.test.mjs
```

## Who makes it

[Dataconto](https://dataconto.com) helps match code owners with AI labs that license private code. The plugin is free, under the MIT license.
