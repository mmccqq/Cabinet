# Agents Workflow

Agents Workflow is a macOS desktop app for people managing multiple coding agents. Review reports across projects, answer decisions that block work, and return to the right Codex thread from an agent profile.

## Getting started

Install the macOS command line tools, stable Rust with Cargo, and Node.js with npm. From the repository root, run

```sh
npm ci
npm run build
open "dist/Agents Workflow.app"
```

Use **Add project** to select the [demo folder](examples/demo), then add any local project folder you want to manage. Each project has its own team, decisions and reports. The app keeps its database in `~/Library/Application Support/Agents Workflow/desk.sqlite`.

## Try it

- **My desk** shows the projects you registered, pending decisions, new reports and file activity. Use **⌘K** to search and **⌘R** to force a rescan. The right panel can be hidden.
- **Workflow Demo → Decisions** includes a practice request. Save only one answer, then use **History → Revisit request** to finish it. The practice item cannot be exported.
- **Project → Agents → Add agent** lets you create a project role locally. Find the README under **Knowledge** and the HTML document under **Reports**.
- **Project → Settings** changes the display name and shared folder. Initialization is optional and creates missing folders and a rules file after confirmation. Removing a project stops monitoring and leaves project files and app history intact.
- **Project → Agents** lets you edit a role and copy setup instructions into an existing agent session. Local edits to imported profiles and initiatives override their file definitions.

## Existing conversations

Open **Project → Messages** or select **Chat** from a role profile. Pick an existing Codex thread by its title and ID. Use **Link role to session** to remember it. Selecting a role or opening a transcript does not send a prompt. Team configuration alone cannot create a session. No automatic matching by agent name occurs.

- Codex reads recent turns from the local app server using the Codex CLI or its VS Code extension binary. **Queue message** targets the exact existing thread. A paused thread may need to be resumed in the original host. Queue confirmation only indicates submission.
- Only sessions whose working folder matches the project root are listed. Refresh to find newly available conversations. Read requests are scoped to the selected project. The app displays recent messages and polls while the thread is visible. It does not save transcripts in its SQLite database.
- Sending uses your Codex account, permissions and billing. Text passes to the local CLI as a process argument. Keep credentials out of messages. Sending a message can cause the agent to take actions. Never rely on chat for a separate required approval.

## Project files

The app checks for changes every five seconds while open. It reads top-level Markdown, HTML and text documents and documents inside `.team` or `*-status` folders. A custom shared subfolder can replace automatic detection. Hidden folders outside approved locations, symlinks, dependency folders and data directories are skipped. Use a dedicated folder for shared documents.

A project can have multiple checkouts. Working directories in the agent profile describe responsibility. The file reader does not run report scripts. Only Messages requires a local Codex installation. Remote images are omitted. HTTPS links require confirmation. Markdown supports tables, inline local images within the shared folder and links to other indexed documents. HTML is shown as sanitized reading content. Use the Finder button to access the full original.

The scanner limits previews to 3 MB per document, 30 MB of text per project, 12 MB per image, 1,800 files and ten subfolder levels. Report history keeps up to five prior snapshots of changed HTML and shared notes/reports observed during a running session. Changes made while the app is closed do not create a snapshot. App data is local and is not encrypted separately from your Mac account.

## Workflow contract

See [the example team](examples/demo/.team) for a project with a lead, an implementation agent and a practice decision. New files can be created by any file-capable agent.

- `project.json` defines name and description. `agents/<id>/profile.json` defines a name, provider, role, branch, dirs and notes. Set `"lead": true` on one profile to designate the project lead.
- `agents/<id>/status.md` uses the headings **Needs your OK**, **Now**, **Next**, **Waiting on**, **Done recently**. Use one bullet per item. Older per-agent Markdown files in a status folder are supported. Informational status edits do not reset a decision.
- `reports/briefing.md` is the lead briefing. Other reports and evidence can be Markdown or HTML. Keep sensitive information out of reports.
- `initiatives/<id>.json` describes a goal, owner, participants, priority, status, dependencies, tasks and links.
- `decisions/<id>.json` contains a unique id, title, author, version, priority, summary, impact, evidence paths and questions. Copy the practice example with a new ID and remove the sample flag to create a real request. Options support single or multiple selections, yes/no and free text. Include local image paths in a question's images array for comparisons. Increment the version for revised proposals.
- Responses remain in the app until you explicitly **Export response** in History. This writes a unique JSON record in the project's shared `responses/` folder. Exclude this folder from public Git repositories. Responses alone do not grant permission to run commands. Project authorization rules continue to apply.
- An agent must be resumed separately to read exported responses. It can acknowledge one by copying its exact `key` and numeric `time` into a new JSON file in `acks/`. Acknowledgment is a self-report. The owner separately records implementation verification.

## Build and test

The React and TypeScript interface lives in `ui/`. The Tauri 2 backend lives in `src-tauri/src/`. The build type-checks the interface, builds Tauri with Cargo and creates the locally signed app and ZIP in `dist/`. The app has not been notarized for distribution.

Run `npm test` for the TypeScript and Rust checks. On macOS, `bash tests/desktop.sh` runs a hidden desktop test with temporary storage, the bundled demo and your checkout. It requires at least one readable local Codex thread in the checkout. The test build disables sending. Use `cargo test --release --manifest-path src-tauri/Cargo.toml local_reads -- --ignored --nocapture` to test the Codex reader, printing only counts.
