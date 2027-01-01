---
name: write-spec
description: Turn an idea into an approved OpenSpec change, then into tickets that match it word for word. Use when someone wants to spec a feature or change, or to make tickets from an existing change in `openspec/changes/`.
---

# Write a spec

You and the human turn an idea into a spec, and the spec into tickets. You end with the spec in `openspec/changes/<change>/` and its tickets on GitHub. The human approves each before you go on.

The repo's own rules win over this skill: read its `CLAUDE.md` or `AGENTS.md`, and the `rules` in `openspec/config.yaml`. To make tickets from a change that is already written, start at step 3.

## Steps

### 1. Agree what it does

If you were started without an idea, your first message is one short question: what do they want to spec? Look at nothing before they answer.

Read the specs in `openspec/specs/` and the open changes that touch the same area. Then ask the human what you can't find out yourself, a few numbered questions at a time, each with the answer you recommend. Cover who it is for, what they do and see, what happens when there is nothing there or it goes wrong, and what is left out.

If the repo has no `openspec/` folder, ask before you add one.

Done when you could write every scenario without guessing.

### 2. Write the change

In `openspec/changes/<change>/`, named for what it does (`add-freezer`):

- `proposal.md`: Why, What Changes (with what is not in it), Capabilities, Impact, and Open Questions for anything only the human can settle.
- `specs/<area>/spec.md`: the requirements and scenarios.

Write behaviour the user can see. How it is built stays out.

Then tell the human where the files are, ask "Ready for me to check this?", and wait. If they want changes, make them and ask again.

Done when both files are written and the human has said yes.

### 3. Check the spec

1. Run `openspec validate` the way the repo says to, or `npx @fission-ai/openspec@2.4.2 validate <change> --strict`. Fix what it reports.
2. Run the **fresh look** below on the change folder.

Done when both pass.

### 4. Get the spec approved

Show the human the scenarios that settle something they haven't talked about, then any open questions, each with your recommended answer. Write their answers into the spec, take the settled questions out of the proposal, and repeat step 3 on what changed.

Done when no question is open and the human has approved the spec.

### 5. Draft the tickets

Write one `.md` file per ticket in an empty folder outside the repo. Size them, and split big work into a parent and children, by steps 2 and 3 of botalot's `create-tickets` skill. Every ticket has:

- a `# ` title
- `**Spec:** openspec/changes/<change>`
- the fields its type needs, in the repo's own ticket format if it has one, otherwise `create-tickets`'s
- `## Acceptance criteria`, holding only lines from the spec, word for word:

```markdown
- [ ] **<scenario title>**: WHEN <step> THEN <step>
- [ ] **Removed**: <title of a requirement the change removes>
```

Each scenario goes in exactly one ticket. A parent has `## Children` and no criteria. Work with no scenario of its own, such as storage, belongs to the first ticket that needs it.

Done when every scenario is in a ticket.

### 6. Check the tickets

1. Run `node "${CLAUDE_SKILL_DIR}/../../bin/botalot.mjs" check-tickets <change> <folder>`, or `npx botalot check-tickets` if that file isn't there. Fix what it reports. If a criterion is missing from the spec and should be there, change the spec and go back to step 3.
2. Run the **fresh look** on the change folder and the drafts.

Done when both pass on the same drafts.

### 7. Get the tickets approved, then file them

Show the human each ticket's title, what it delivers and what blocks it. Ask two things at once: whether to file them, and whether to commit the spec, since the tickets link to it. File only once they say yes to the tickets.

File them by step 6 of `create-tickets`, parents first, replacing draft file names with issue numbers. Nothing else in the text changes.

Done when every draft is a ticket on GitHub and the human has the list of links.

## Fresh look

You wrote the text, so you can't judge whether it is clear. Start a separate agent that can only read. Give it the path `${CLAUDE_SKILL_DIR}/fresh-look.md` and the paths to check, and nothing about the conversation.

Fix each finding, or tell the human why you left it. A finding that needs a decision goes to the human. Then run it again with a new agent. After three rounds, stop and show the human what is left.

It passes when the agent answers "Clear", or when the human has chosen to leave everything it still reports.
