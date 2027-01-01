---
name: write-spec
description: Turn an idea into an approved OpenSpec spec, then file the ticket that adds it to the repo, and a design ticket if it needs one. Use when someone wants to spec a feature or change a spec.
---

# Write a spec

You and the human turn an idea into a spec. You end with one ticket on GitHub that adds the spec to the repo, and a design ticket blocked by it when the spec needs screens designing. Make no tickets to build the feature: that is a later step, not part of this skill.

Follow the repo's own rules on how a spec is worded: read its `CLAUDE.md` or `AGENTS.md`, and the `rules` in `openspec/config.yaml`. What the tickets look like is fixed by this skill.

OpenSpec's files live in the folder named by `openspec` in the repo's `.factory/contract.json`, or in `openspec/` when it names none or there is no contract. That is `<openspec>` below. `<openspec>/specs/` says what is built now. A new or changed spec goes in `<openspec>/changes/`, and moving it into `specs/` once it is built is not part of this skill.

`botalot` below is `node "${CLAUDE_SKILL_DIR}/../../bin/botalot.mjs"`, or `npx botalot` if that file isn't there.

## Steps

### 1. Agree what it does

If you were started without an idea, your first message is one short question: what do they want to spec? Look at nothing before they answer.

Read the specs in `<openspec>/specs/` and the open changes in `<openspec>/changes/` that touch the same area.

Then ask the human what you can't find out yourself, a few numbered questions at a time, each with the answer you recommend. Cover who it is for, what they do and see, what happens when there is nothing there or it goes wrong, and what is left out.

If `<openspec>` doesn't exist, ask before you add it.

Done when you could write every scenario without guessing.

### 2. Write the spec

In `<openspec>/changes/<change>/`, named for what it does (`add-freezer`), write two files. Don't commit them: the ticket is what adds them to the repo.

`proposal.md`, short, with these sections and no others. Its title names both tickets.

```markdown
# <Feature>

## Why
<The problem it solves, for whom.>

## What Changes
- <What the user gets.>
- Not included: <what is left out>
```

`specs/<area>/spec.md`, named for the part of the app (`freezer`). One change holds one area: if the work needs two, agree with the human which to spec first.

```markdown
## ADDED Requirements

### Requirement: <title>
The user SHALL <what they can do or see>.

#### Scenario: <title>
- **WHEN** <what the user does>
- **THEN** <what they see>
```

If the area already has a spec in `<openspec>/specs/`, put a requirement you change under `## MODIFIED Requirements`, with its whole new text and the same title, and one you take out under `## REMOVED Requirements`, with a `**Reason**` and a `**Migration**` line.

Write behaviour the user can see. How it is built stays out.

Then tell the human where the files are, ask "Ready for me to check this?", and wait. If they want changes, make them and ask again.

Done when both files are written and the human has said yes.

### 3. Check the spec

1. Run `botalot check-spec <change>`. Fix what it reports.
2. Run the **fresh look** below on the change folder.

Done when both pass.

### 4. Get the spec approved

Show the human the scenarios that settle something they haven't talked about, then any open questions, each with your recommended answer. Write their answers into the spec, and repeat step 3 on what changed.

Then ask whether its screens need designing or changing, with your recommended answer.

Done when no question is open, the human has approved the spec, and you know whether it needs design.

### 5. Write the tickets

Use an empty folder outside the repo.

1. Run `botalot spec-tickets <change> <folder>`, with `--design` if the spec needs design. It writes `spec.md`, and `design.md` with `--design`, in the one format these tickets have. Don't edit them: to change the words, change the proposal or spec, go back to step 3, and write the tickets again in a new folder.
2. Run `botalot check-tickets <change> <folder>`.

Done when the check passes.

### 6. Get the tickets approved, then file them

Show the human each ticket's title and ask whether to file them. File only once they say yes.

The first line of a draft is the ticket's title and the rest is its body.

1. File `spec.md` with the label `factory:refined`.
2. If there is a `design.md`, put the spec ticket's number in place of `#<spec ticket>`, run `check-tickets` again, and file it with the label `factory:new`. It isn't `factory:refined`, because no workflow can do design yet.

If the repo doesn't have those labels, file without them and say so.

Then tell the human the change folder on their machine is only a draft now that the ticket holds it, and ask whether to delete it. Left there, it gets in the way when the ticket's pull request is pulled.

Done when the tickets are on GitHub and the human has their links.

## Fresh look

You wrote the text, so you can't judge whether it is clear. Start a separate agent that can only read. Give it the path `${CLAUDE_SKILL_DIR}/fresh-look.md` and the path of the change folder, and nothing about the conversation.

Fix each finding, or tell the human why you left it. A finding that needs a decision goes to the human. Then run it again with a new agent. After three rounds, stop and show the human what is left.

It passes when the agent answers "Clear", or when the human has chosen to leave everything it still reports.
