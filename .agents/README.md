# Shared agent instructions (v.1.0.8)

This folder is the **single source of truth** for the instructions given to every coding agent used on this
repository — OpenAI Codex, Claude Code, GitHub Copilot, Google Gemini / Antigravity and Bionic / LM Studio. Each agent reads the same documents through its
own mechanism, so guidance is written once here and never copied.

> **The rule:** edit files in `.agents/` (or `AGENTS.md`). Never edit the copies under `.claude/` or
> `.github/` — they are pointers, and anything written into them will drift away from the original.

## Layout

```
AGENTS.md                              the shared instructions themselves — style, scope, testing, Matter specs
.agents/rules/<topic>.instructions.md  deep guidance for one topic, read when relevant
.agents/skills/<name>/SKILL.md         a runnable workflow the user invokes on demand
```

### Rules

Reference documents. They are not loaded all the time — an agent opens the one relevant to the task.

| File                                            | Topic                                                 |
| ----------------------------------------------- | ----------------------------------------------------- |
| `rules/testing.instructions.md`                 | Testing standards for unit tests                      |
| `rules/matterbridge.instructions.md`            | Creating endpoints and using the single-class devices |
| `rules/plugin-frontend.instructions.md`         | Serving a plugin's own frontend SPA and REST API      |
| `rules/matterbridge-chip-tests.instructions.md` | The Matterbridge CHIP conformance test harness        |

Each starts with YAML frontmatter holding a human-readable `name` and a `description` that ends with the file's version:

```yaml
---
name: 'Testing Standards'
description: 'Testing standards for unit tests in the project v.1.0.8'
---
```

### Skills

Multi-step workflows a user asks for by name, rather than background reference material.

| Skill                            | Purpose                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `chip-tool`                      | Pair or unpair Matterbridge and drive it with CHIP Tool                                    |
| `matterjs-pr-workflow`           | Sync the matter.js fork, implement and validate changes, and open an upstream PR           |
| `post-publish-check`             | Run every docker:run:hub script after a publish and check the logs for warnings and errors |
| `verify-agent-context`           | Check which agent is running and that it loaded this setup                                 |
| `verify-npm-alignment`           | Check Matterbridge and workspace package alignment on npm latest and dev tags              |
| `verify-server-endpoint-context` | Check server endpoint context, type narrowing, forwarding, observables and Matter comments |
| `verify-version-alignment`       | Check package, Docker, test helper, docs update and workflow versions                      |

Each is a folder containing `SKILL.md`, whose frontmatter carries a `name` matching the folder and a
`description` that decides when the skill is offered:

```yaml
---
name: verify-agent-context
description: Verify which coding agent is running and that it loaded ... v.1.0.0
---
```

Optional `scripts/`, `references/` and `assets/` subfolders are supported alongside `SKILL.md`.

## How each agent reaches these files

|             | Codex                                      | Claude Code                                         | Copilot                                                       | Gemini / Antigravity                                       | Bionic / LM Studio                                         |
| ----------- | ------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| Entry point | `AGENTS.md` — read natively                | `AGENTS.md` — read natively                         | `AGENTS.md` — read natively                                   | `AGENTS.md` — read natively                                | `AGENTS.md` — read natively from the working directory     |
| Rules       | listed in `AGENTS.md`, read on demand      | `.claude/rules/*` pointers, auto-loaded by `paths:` | `.github/instructions/*` pointers, auto-applied by `applyTo:` | listed in `AGENTS.md`, read on demand                      | listed in `AGENTS.md`, read on demand                      |
| Skills      | discovered automatically, run with `$name` | `.claude/skills/*` → `/name`                        | `.github/skills/*` → `/name`                                  | discovered automatically from `.agents/skills/*` → `/name` | discovered automatically from `.agents/skills/*` → `@name` |

All five agents use the repository root `AGENTS.md` directly. Start Bionic / LM Studio in the repository root
because it only reads `AGENTS.md` from the working directory and does not load a global or parent-folder
`AGENTS.md`.

Codex, Gemini / Antigravity and Bionic / LM Studio discover skills in `.agents/skills/`. Some Copilot clients
also discover skills there. The rule and skill files in `.claude/` and `.github/` contain frontmatter and a
pointer to the shared file. For example, a Claude Code rule looks like this.

```markdown
---
description: 'Testing standards for unit tests in the project v.1.0.8'
paths:
  - '**/*.test.ts'
---

Read and follow [.agents/rules/testing.instructions.md](../../../.agents/rules/testing.instructions.md) in full. It is the single source for this guidance.
```

The frontmatter is what makes the tool load the file at the right moment; the body just redirects here. The
`.claude/skills/*` and `.github/skills/*` wrappers work the same way for skills: both agents follow the link
when the skill runs, and both also read the mirror's `description` to offer the skill on their own.

## Adding to this folder

**A new rule:**

1. Write `.agents/rules/<topic>.instructions.md` with a human-readable `name` and a `description` ending in `v.1.0.0` in its frontmatter.
2. List the rule under _Additional Agent Guidance_ in `AGENTS.md` so Codex, Gemini / Antigravity and
   Bionic / LM Studio can find it on demand.
3. Create the two pointer files, copying the frontmatter style of an existing pair and setting the
   `paths:` / `applyTo:` globs that should trigger it:
   - `.claude/rules/<topic>/<topic>.instructions.md`
   - `.github/instructions/<topic>/<topic>.instructions.md`

**A new skill:**

1. Write `.agents/skills/<name>/SKILL.md` with `name` (matching the folder) and `description`.
2. Add a bullet for it in `AGENTS.md` under _Additional Agent Guidance_.
3. Create the two pointer skills, each holding frontmatter (`name` matching its own folder, the same
   `description`, and an `argument-hint`) plus a link back to the document above:
   - `.claude/skills/<name>/SKILL.md`
   - `.github/skills/<name>/SKILL.md`

Keep the description identical across a document and its pointers, so the tools describe the same
thing in the same words. The one exception is a Copilot instruction pointer under `.github/instructions/`:
its `description` drops the version, which moves to the end of a `name` holding the rule title.

## Versions

Every file carries a version as `v.MAJOR.MINOR.PATCH` at the end of its `description`, except a Copilot
instruction pointer (end of its `name`) and `AGENTS.md` (its title line). Copilot skill pointers keep it in
the `description` like every other skill. Bump it when the content changes, and bump it in the pointers too —
they must always agree with the document they point at.

## Checking it works

Run `/verify-agent-context` (Claude Code, Copilot, Gemini / Antigravity), `$verify-agent-context` (Codex) or
`@verify-agent-context` (Bionic / LM Studio) in a fresh session. It reports which agent is running, whether
`AGENTS.md` and the global instructions reached its context, which rules and skills it can see, and whether it
can actually read a rule file — which is the quickest way to catch a pointer that a
tool did not follow.
