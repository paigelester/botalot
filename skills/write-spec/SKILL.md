---
name: write-spec
description: Turn an idea into an approved OpenSpec change, then have Botalot file the ticket that adds it to the repo, and a design ticket if it needs one. Use when someone wants to spec a feature or change a spec.
---

# Write a spec

You and the human turn an idea into a short proposal and a spec. Botalot runs the order: it creates the files, checks them, writes the tickets and puts them on GitHub. You do the three things that need judgment: talk the idea through, write the words, and fix what the checks find.

It ends with one ticket that adds the spec to the repo, and a design ticket blocked by it when the spec needs screens designing. Make no tickets to build the feature: that is a later step, not part of this skill.

`botalot` below is exactly `node "${CLAUDE_SKILL_DIR}/../../bin/botalot.mjs"`. Run each command by itself, from the repo, with nothing added. Each one ends with a "Next:" line that says what to do. Follow it, and never do a step's work another way: don't create the files, write tickets or file issues yourself.

Follow the repo's own rules on how a spec is worded: read its `CLAUDE.md` or `AGENTS.md`, and the `rules` in `openspec/config.yaml`.

## Steps

### 1. Talk through the idea

If you were started without an idea, your first message is one short question: what do they want to spec? Look at nothing before they answer.

Read the specs and open changes in the repo's `openspec/` folder that touch the same area. Its place can differ: `openspec` in `.factory/contract.json` names it.

Then ask the human what you can't find out yourself, a few numbered questions at a time, each with the answer you recommend. Cover who it is for, what they do and see, what happens when there is nothing there or it goes wrong, and what is left out.

Done when you could write every scenario without guessing.

### 2. Create the files

Run `botalot spec create <change> <area> "<Title>"`: the change is named for what it does (`add-freezer`), the area for the part of the app (`freezer`), and the title names the tickets (`Freezer`).

One change holds one area. If the work needs two, agree with the human which to spec first.

To carry on with a change from an earlier session, run `botalot spec status <change>` instead.

Done when both files exist.

### 3. Fill them in

Fill in the blanks. Keep the headings as they are, and add a requirement or scenario by copying the shape of the first. Say what is left out as a last line under "What Changes": `- Not included: ...`.

Write behaviour the user can see. How it is built stays out.

Then tell the human where the files are, ask "Ready for me to check this?", and wait. If they want changes, make them and ask again.

Done when no blank is left and the human has said yes.

### 4. Check, fix, check again

Run `botalot spec check <change>`, with a timeout of 10 minutes. It checks the format, then a fresh Claude that hasn't seen this conversation checks the content.

When it fails, fix what it lists, ask the human about anything that is theirs to decide, and run it again. Keep going until it passes. After three failed rounds it stops: show the human what is left and do what they choose.

Done when it passes, or the human has chosen to leave what it still lists.

### 5. Get it approved

Show the human the whole proposal and spec. Point out the scenarios that settle something you haven't talked about. Ask whether the screens need designing or changing, with your recommended answer.

If they want changes, make them and go back to step 4. When they are happy, run `botalot spec approve <change>`, with `--design` if it needs design. Claude Code asks them to confirm: that is their approval.

Done when Botalot has written the tickets.

### 6. File the tickets

Show the human the tickets' titles and where the files are. Then run `botalot spec file <change>`. Claude Code asks them to confirm, and Botalot puts the tickets on GitHub.

Done when the human has the links.
