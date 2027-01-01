// The spec ticket and the design ticket, in their one fixed format. No agent, no GitHub.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTRACT_FILE, DEFAULT_SPECS, specsFolder } from "./contract.mjs";
import { runShell, toolCommand } from "./exec.mjs";

export const SPEC_DRAFT = "spec.md";
export const DESIGN_DRAFT = "design.md";
const SPEC_NUMBER = "#<spec ticket>";

const lines = (text) => text.replace(/\r\n/g, "\n").trim().split("\n").map((l) => l.trimEnd());

/** The spec's own `# ` title, which names both tickets. */
function specTitle(spec) {
  return lines(spec)[0].match(/^#\s+(.+)$/)?.[1] ?? null;
}

/** What stops a spec going in a ticket. `openspec validate` checks the rest of its shape. */
export function specProblems(spec) {
  const problems = [];
  if (!specTitle(spec)) problems.push('The spec has no title: start it with a "# " line.');
  let scenario = null;
  const finish = () => {
    for (const step of ["WHEN", "THEN"]) if (scenario && !scenario.steps.has(step)) problems.push(`Scenario "${scenario.title}" has no ${step} step.`);
    scenario = null;
  };
  for (const line of lines(spec)) {
    if (/^#{1,6}\s/.test(line)) {
      finish();
      const title = line.match(/^####\s+Scenario:\s*(.+)$/i)?.[1];
      if (title) scenario = { title, steps: new Set() };
    }
    const step = line.match(/^\s*[-*]\s+\*\*(WHEN|THEN)\*\*/i);
    if (scenario && step) scenario.steps.add(step[1].toUpperCase());
  }
  finish();
  return problems;
}

/** The ticket that adds a spec to the repo. Its first line is the ticket's title. */
export function specTicket(path, spec) {
  const text = lines(spec).join("\n");
  // The fence has to be longer than any inside the spec, or the spec would end early.
  const longest = Math.max(2, ...[...text.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1].length));
  const fence = "`".repeat(longest + 1);
  return `Spec: ${specTitle(spec)}

**Type:** spec

## Purpose
Add new spec to the repository.

## Acceptance criteria
- [ ] The spec is at \`${path}\`, word for word as below
- [ ] The OpenSpec format check passes

## Spec
${fence}markdown
${text}
${fence}
`;
}

/** The ticket that designs the screens for a spec, blocked by the spec's ticket. */
export function designTicket(path, spec) {
  return `Design: ${specTitle(spec)}

**Type:** design

## Purpose
Design the screens for a spec.

## Blocked by
${SPEC_NUMBER} Spec: ${specTitle(spec)}

## Spec
\`${path}\`

## Acceptance criteria
- [ ] Every scenario in the spec is covered by a screen
- [ ] The screens follow the design system, or the additions are approved
- [ ] The approved screens are on the design map
`;
}

/** A ticket's parts in order: what comes before the first section, then each `## ` section outside a code fence. */
function parts(text) {
  const found = [{ name: "the title and type", body: [] }];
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

function readSpec(repo, area) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(area)) throw new Error(`"${area}" is not an area. Give the name of a folder in ${specsFolder(repo)}/, such as freezer.`);
  const path = `${specsFolder(repo)}/${area}/spec.md`;
  if (!existsSync(join(repo, path))) throw new Error(`${path} is missing. Write the spec there first, or change "specs" in ${CONTRACT_FILE}.`);
  const spec = readFileSync(join(repo, path), "utf8");
  const problems = specProblems(spec);
  if (problems.length) throw new Error(`The spec isn't ready for a ticket:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  return { path, spec };
}

/**
 * OpenSpec's own format check on one spec. OpenSpec only looks in openspec/specs/, so it gets a copy laid out that
 * way, and the repo can keep its specs anywhere.
 */
export async function checkSpec(repo, area) {
  const { path, spec } = readSpec(repo, area);
  const copy = mkdtempSync(join(tmpdir(), "botalot-openspec-"));
  try {
    mkdirSync(join(copy, DEFAULT_SPECS, area), { recursive: true });
    writeFileSync(join(copy, DEFAULT_SPECS, area, "spec.md"), spec);
    const openspec = toolCommand("BOTALOT_OPENSPEC_CMD", "npx --yes @fission-ai/openspec@2.4.2").join(" ");
    const { code, output } = await runShell(`${openspec} validate ${area} --type spec --strict --no-interactive`, { cwd: copy, env: { OPENSPEC_TELEMETRY: "0" } });
    return { ok: code === 0, path, output: output.trim() };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** Write a spec's ticket into a folder, and its design ticket when it needs one. Returns the file names. */
export function writeTickets(repo, area, dir, { design = false } = {}) {
  const { path, spec } = readSpec(repo, area);
  mkdirSync(dir, { recursive: true });
  if (readdirSync(dir).length) throw new Error(`${dir} is not empty. Give a new folder for the draft tickets.`);
  const drafts = { [SPEC_DRAFT]: specTicket(path, spec), ...(design && { [DESIGN_DRAFT]: designTicket(path, spec) }) };
  for (const [file, text] of Object.entries(drafts)) writeFileSync(join(dir, file), text);
  return Object.keys(drafts);
}

/** Check a folder of drafts against the spec and the fixed format: a spec ticket, and at most a design ticket. */
export function checkTickets(repo, area, dir) {
  const { path, spec } = readSpec(repo, area);
  if (!existsSync(dir)) throw new Error(`${dir} does not exist. Give the folder that holds the draft tickets.`);
  const expected = { [SPEC_DRAFT]: specTicket(path, spec), [DESIGN_DRAFT]: designTicket(path, spec) };
  const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const problems = files.includes(SPEC_DRAFT) ? [] : [`There is no ${SPEC_DRAFT}, the ticket that adds the spec.`];
  for (const file of files) {
    if (expected[file]) problems.push(...formatProblems(file, readFileSync(join(dir, file), "utf8"), expected[file]));
    else problems.push(`${file} is neither the spec ticket nor the design ticket. A spec has no other tickets yet.`);
  }
  return { problems, tickets: files.length };
}
