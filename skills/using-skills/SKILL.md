---
name: using-skills
description: Find and apply the right skill or workflow for the work at hand. Use at the start of every session and before starting any new task, request or change of direction, to decide which skills apply and in what order. Governs how all other skills are discovered and invoked.
---

# Using skills

Before doing any piece of work, check whether a skill covers it, and if one does, follow it. Skills hold the agreed procedure, checks and output format for a type of work; skipping them means redoing work to the wrong standard.

## When to run this

- At the start of every session, before the first task.
- Whenever a new request arrives, including follow-ups that change the kind of work (e.g. from "write requirements" to "review the code").
- When you're unsure how to approach a task, or about to improvise a procedure.
- When a skill you're following hands off to "the next step".

## Procedure

1. **Name the work.** Write one line describing what's being asked and what the output is (a document, code change, review, decision).
2. **List what's available.** Check the skills loaded in this session (their names and descriptions), then the skill index below.
3. **Match on the description.** A skill applies when its description covers the work, even partially. If there's even a moderate chance a skill applies, open it and read it before deciding it doesn't.
4. **Pick the order** when more than one applies:
   - Earlier lifecycle stages first (e.g. product before engineering before testing).
   - Process skills (framing, planning, scoping) before execution skills (writing, coding).
   - Verification and review skills last, and run independently of the author where possible.
5. **Say which skills you're using** in one line before starting, e.g. "Using idea-framing, then user-personas." If none applies, say so and say what you'll do instead.
6. **Follow the skill as written.** Use its steps, output format, file locations and end-of-skill checks. Don't skip checks or merge steps to save time. Where the project's CLAUDE.md or the user's instructions conflict with a skill, they win; note the deviation.
7. **Re-check at hand-offs.** When one skill finishes, come back to step 1 for the next piece of work rather than carrying on informally.
8. **Record gaps.** If the same kind of work keeps coming up with no skill for it, note it as a candidate skill for botalot.

## Rules

- Skills are procedures, not roles. Apply the steps; don't adopt a character or persona.
- A skill's description decides whether it applies, not how busy or simple the task seems. "This is quick" isn't a reason to skip one.
- Don't invent a skill name. Only invoke skills that exist in this session or the repo.
- If a task needs isolation (an independent review, a long research sweep), run that skill in a separate agent, give it the inputs, and ask for the skill's output format back.

## Skill index

Find the question that matches the work, then use the skill it points to.

```
Meta
  Starting a session or a new task? ───────────────→ using-skills
  Writing any reply or text for the user? ─────────→ clear-replies

Factory
  Setting up a repo for the factory? ──────────────→ setup-factory
  Turning an idea into a spec and its ticket? ─────→ write-spec (from a terminal: botalot start spec)
  Turning work into tickets, with no spec? ──────────────────────→ create-tickets
  Routing a selected ticket? ──────────────────────→ the route workflow (below), not a skill
  Reading, labelling or handing off a ticket? ─────→ factory-labels
  Implementing a ticket from ready to PR? ─────────→ the implement workflow (below), not a skill
  Fixing failed checks or comments on a PR? ───────→ the fix-pr workflow (below), not a skill
  Merging a PR, or closing out a merged one? ──────→ merge-pr
  Telling the human you need them or are done? ────→ notify

Step skills (one job each; a workflow runs them, or use one alone)
  Building a ticket's change in the working tree? ─→ build
  Judging a ticket's risk and solvability? ────────→ route
  Answering a PR's failed checks and feedback? ────→ fix-pr
  Reviewing a change's code against its ticket? ───→ review-code
```

## Workflows

A workflow that has been built is a file in botalot's `workflows/` folder, run by the driver (`botalot`), not by you chaining skills. The driver runs each step, checks each gate and stops when it needs a human. When asked to implement a ticket, start its run rather than doing the steps yourself:

```
botalot start implement <ticket>    claim → build → verify → review → squash → PR → hand-off
botalot start route <ticket>        judge risk and solvability, pick the owner, post the plan
botalot start fix-pr <ticket>       fix and answer the PR's failed checks, review threads and comments
botalot pick [ticket]               the human's pick of what to work on next: refined → selected
botalot approve <ticket>            the human's approval of a routed ticket: selected → ready
botalot board                       the tickets waiting on the human
botalot next                        carry on a waiting run (after the human's step, or an answer)
botalot status                      what is running or waiting
```

On a human-owned ticket the developer is the build step: the run waits for them, then runs the same verify and review gates on their work.

The chains below have no workflow file yet. Follow them by hand, starting at the first step that hasn't been done:

```
Idea to spec ticket: write-spec; botalot files the spec ticket, and a design ticket if needed
Create tickets:      a grill session (when the work is fuzzy) → create-tickets
PR workflow:         the fix-pr workflow (until green, threads answered) → merge-pr (pre-filter, risk, merge or notify human) → close-out
```

Only list skills and workflows that exist in the repo. When adding a skill, add its question to the skill index in the same change.
