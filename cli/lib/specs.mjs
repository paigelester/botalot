// The spec ticket and the design ticket, in their one fixed format. No agent, no GitHub.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTRACT_FILE, DEFAULT_OPENSPEC, openspecFolder } from "./contract.mjs";
import { runShell, toolCommand } from "./exec.mjs";

export const SPEC_DRAFT = "spec.md";
export const DESIGN_DRAFT = "design.md";
const SPEC_NUMBER = "#<spec ticket>";

const lines = (text) => text.replace(/\r\n/g, "\n").trim().split("\n").map((l) => l.trimEnd());

/** The sections a proposal has, and no others, so every spec ticket reads the same. */
const PROPOSAL_SECTIONS = ["## Why", "## What Changes"];

const BLANKS = ["<The problem it solves, and for whom>", "<What the user gets>", "<What they can do or see>", "<what they can do or see>", "<What happens>", "<what the user does>", "<what they see>"];

const PROPOSAL_TEMPLATE = (title) => `# ${title}

## Why
<The problem it solves, and for whom>

## What Changes
- <What the user gets>
`;

const SPEC_TEMPLATE = `## ADDED Requirements

### Requirement: <What they can do or see>
The user SHALL <what they can do or see>.

#### Scenario: <What happens>
- **WHEN** <what the user does>
- **THEN** <what they see>
`;

/** The proposal's `# ` title, which names both tickets. */
function titleOf(proposal) {
  return lines(proposal)[0].match(/^#\s+(.+)$/)?.[1] ?? null;
}

/** What stops a change going in a ticket. OpenSpec's own check covers the rest of its shape. */
export function specProblems({ proposal, spec }) {
  const problems = [];
  const title = titleOf(proposal);
  if (!title || /^proposal$/i.test(title)) problems.push('The proposal needs a title that names the feature, such as "# Freezer", on its first line.');
  const sections = parts(proposal).slice(1);
  if (sections.map((p) => p.name).join("\n") !== PROPOSAL_SECTIONS.join("\n")) problems.push(`The proposal's sections must be ${PROPOSAL_SECTIONS.map((n) => `"${n}"`).join(" then ")}, and nothing else.`);
  for (const { name, body } of sections) if (!body.join("")) problems.push(`The proposal's "${name}" is empty.`);

  let scenario = null;
  const finish = () => {
    for (const step of ["WHEN", "THEN"]) if (scenario && !scenario.steps.has(step)) problems.push(`Scenario "${scenario.title}" has no ${step} step.`);
    scenario = null;
  };
  for (const line of lines(spec)) {
    if (/^#{1,6}\s/.test(line)) {
      finish();
      const named = line.match(/^####\s+Scenario:\s*(.+)$/i)?.[1];
      if (named) scenario = { title: named, steps: new Set() };
    }
    const step = line.match(/^\s*[-*]\s+\*\*(WHEN|THEN)\*\*/i);
    if (scenario && step) scenario.steps.add(step[1].toUpperCase());
  }
  finish();
  const blanks = [...new Set(`${proposal}\n${spec}`.match(/<[^<>\n]+>/g) ?? [])].filter((blank) => BLANKS.includes(blank));
  for (const blank of blanks) problems.push(`${blank} still needs filling in.`);
  return problems;
}

/** A file's text in a code block. The fence is longer than any inside the file, or the file would end early. */
function fenced(file) {
  const text = lines(file).join("\n");
  const longest = Math.max(2, ...[...text.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}markdown\n${text}\n${fence}`;
}

/** The ticket that adds a change's proposal and spec to the repo. Its first line is the ticket's title. */
export function specTicket({ proposalPath, specPath, proposal, spec }) {
  return `Spec: ${titleOf(proposal)}

## Purpose
Add new spec to the repository.

## Acceptance criteria
- [ ] The proposal is at \`${proposalPath}\`, word for word as below
- [ ] The spec is at \`${specPath}\`, word for word as below
- [ ] The OpenSpec format check passes

## Proposal
${fenced(proposal)}

## Spec
${fenced(spec)}
`;
}

/** The ticket that designs the screens for a spec, blocked by the spec's ticket. */
export function designTicket({ specPath, proposal }) {
  return `Design: ${titleOf(proposal)}

## Purpose
Design the screens for a spec.

## Blocked by
${SPEC_NUMBER} Spec: ${titleOf(proposal)}

## Spec
\`${specPath}\`

## Acceptance criteria
- [ ] Every scenario in the spec is covered by a screen
- [ ] The screens follow the design system, or the additions are approved
- [ ] The approved screens are on the design map
`;
}

/** A ticket's parts in order: what comes before the first section, then each `## ` section outside a code fence. */
function parts(text) {
  const found = [{ name: "the title", body: [] }];
  let fence = null;
  for (const line of lines(text)) {
    const mark = line.match(/^(`{3,})/)?.[1];
    if (fence) {
      if (line === fence) fence = null;
    } else if (mark) fence = mark;
    else if (/^##\s/.test(line)) {
      found.push({ name: line, body: [] });
      continue;
    }
    found.at(-1).body.push(line);
  }
  return found.map(({ name, body }) => ({ name, body: body.join("\n").trim().split("\n") }));
}

/** A ticket's title, which is its first line, and its body, which is the rest. */
export function splitTicket(text) {
  const [title, ...body] = text.replace(/\r\n/g, "\n").split("\n");
  return { title, body: body.join("\n").trim() };
}

/** Every way a draft differs from the fixed format. Only the spec ticket's number in "Blocked by" may be filled in. */
export function formatProblems(file, text, expected) {
  const want = parts(expected);
  const got = parts(text.replace(/^(## Blocked by\s+)#\d+ /m, `$1${SPEC_NUMBER} `));
  const names = (list) => list.map((p) => p.name);
  const problems = [];
  for (const name of names(want)) if (!names(got).includes(name)) problems.push(`${file} is missing "${name}".`);
  for (const name of names(got)) if (!names(want).includes(name)) problems.push(`${file} has a section the format doesn't: "${name}".`);
  if (problems.length) return problems;
  if (names(got).join("\n") !== names(want).join("\n")) return [`${file} has its sections in the wrong order or twice. The order is: ${names(want).slice(1).join(", ")}.`];
  want.forEach((part, i) => {
    const body = got[i].body;
    const at = Array.from({ length: Math.max(part.body.length, body.length) }, (_, n) => n).find((n) => part.body[n] !== body[n]);
    if (at !== undefined) problems.push(`${file} differs in "${part.name}". It should say: ${part.body[at] ?? "(nothing more)"}\n  It says: ${body[at] ?? "(nothing more)"}`);
  });
  return problems;
}

const isName = (v) => /^[a-z0-9][a-z0-9-]*$/.test(v);

/** Create a change's two files with their fixed sections, for Claude to fill in. Never writes over one that is there. */
export function createChange(repo, change, area, title) {
  for (const [what, name] of [["change", change], ["area", area]]) if (!isName(name)) throw new Error(`"${name}" can't name the ${what}. Use lowercase words joined by dashes, such as ${what === "change" ? "add-freezer" : "freezer"}.`);
  if (!title.trim() || /[\r\n]/.test(title) || /^proposal$/i.test(title.trim())) throw new Error("Give the feature's name as the title, such as Freezer. It names the tickets.");
  const dir = `${openspecFolder(repo)}/changes/${change}`;
  if (existsSync(join(repo, dir))) throw new Error(`${dir}/ already exists. To carry on with it, run: spec status ${change}`);
  const proposalPath = `${dir}/proposal.md`;
  const specPath = `${dir}/specs/${area}/spec.md`;
  mkdirSync(join(repo, dir, "specs", area), { recursive: true });
  writeFileSync(join(repo, proposalPath), PROPOSAL_TEMPLATE(title.trim()));
  writeFileSync(join(repo, specPath), SPEC_TEMPLATE);
  const built = `${openspecFolder(repo)}/specs/${area}/spec.md`;
  const notes = existsSync(join(repo, built)) ? [`${built} already says what is built. Put a requirement you change under "## MODIFIED Requirements", with its whole new text and the same title, and one you take out under "## REMOVED Requirements", with a **Reason** and a **Migration** line.`] : [];
  return { proposalPath, specPath, notes };
}

/** Read a change from `<openspec folder>/changes/<change>/`: its proposal and its one spec. */
export function readChange(repo, change) {
  const dir = `${openspecFolder(repo)}/changes/${change}`;
  if (!isName(change)) throw new Error(`"${change}" is not a change. Give the name of a folder in ${openspecFolder(repo)}/changes/, such as add-freezer.`);
  const proposalPath = `${dir}/proposal.md`;
  if (!existsSync(join(repo, proposalPath))) throw new Error(`${proposalPath} is missing. Write it first, or change "openspecLocation" in ${CONTRACT_FILE}.`);
  const specsDir = join(repo, dir, "specs");
  const areas = existsSync(specsDir) ? readdirSync(specsDir).filter((area) => existsSync(join(specsDir, area, "spec.md"))) : [];
  if (areas.length !== 1) throw new Error(`${dir}/specs/ must hold one <area>/spec.md, and it has ${areas.length || "none"}. A spec ticket adds one spec, so give each area its own change.`);
  const specPath = `${dir}/specs/${areas[0]}/spec.md`;
  const files = { proposalPath, specPath, proposal: readFileSync(join(repo, proposalPath), "utf8"), spec: readFileSync(join(repo, specPath), "utf8") };
  const problems = specProblems(files);
  if (problems.length) throw Object.assign(new Error(`The change isn't ready for a ticket:\n${problems.map((p) => `- ${p}`).join("\n")}`), { problems });
  return files;
}

/**
 * OpenSpec's own format check on one change. OpenSpec only looks in `openspec/`, so it gets a copy under that name,
 * and the repo can keep the folder anywhere.
 */
export async function checkSpec(repo, change) {
  const { specPath } = readChange(repo, change);
  const copy = mkdtempSync(join(tmpdir(), "botalot-openspec-"));
  try {
    cpSync(join(repo, openspecFolder(repo)), join(copy, DEFAULT_OPENSPEC), { recursive: true });
    const openspec = toolCommand("BOTALOT_OPENSPEC_CMD", "npx --yes @fission-ai/openspec@2.4.2").join(" ");
    const { code, output } = await runShell(`${openspec} validate ${change} --type change --strict --no-interactive`, { cwd: copy, env: { OPENSPEC_TELEMETRY: "0" } });
    // OpenSpec passes a change to a requirement that no built spec has, and only mentions that it could never be merged in.
    if (code !== 0 && !/has issues/.test(output)) throw new Error(`OpenSpec's format check could not run:\n${output.trim()}`);
    return { ok: code === 0 && !output.includes("Archive would refuse"), path: specPath, output: output.trim() };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** Write a spec's ticket into a folder, and its design ticket when it needs one. Returns the file names. */
export function writeTickets(repo, change, dir, { design = false } = {}) {
  const files = readChange(repo, change);
  mkdirSync(dir, { recursive: true });
  if (readdirSync(dir).length) throw new Error(`${dir} is not empty. Give a new folder for the draft tickets.`);
  const drafts = { [SPEC_DRAFT]: specTicket(files), ...(design && { [DESIGN_DRAFT]: designTicket(files) }) };
  for (const [file, text] of Object.entries(drafts)) writeFileSync(join(dir, file), text);
  return Object.keys(drafts);
}

/** Check a folder of drafts against the spec and the fixed format: a spec ticket, and at most a design ticket. */
export function checkTickets(repo, change, dir) {
  const wanted = readChange(repo, change);
  if (!existsSync(dir)) throw new Error(`${dir} does not exist. Give the folder that holds the draft tickets.`);
  const expected = { [SPEC_DRAFT]: specTicket(wanted), [DESIGN_DRAFT]: designTicket(wanted) };
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const problems = files.includes(SPEC_DRAFT) ? [] : [`There is no ${SPEC_DRAFT}, the ticket that adds the spec.`];
  for (const file of files) {
    if (expected[file]) problems.push(...formatProblems(file, readFileSync(join(dir, file), "utf8"), expected[file]));
    else problems.push(`${file} is neither the spec ticket nor the design ticket. A spec has no other tickets yet.`);
  }
  return { problems, tickets: files.length };
}
