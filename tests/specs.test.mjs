import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { designTicket, formatProblems, specProblems, specTicket } from "../cli/lib/specs.mjs";

const PROPOSAL = `# Freezer

## Why
People forget what they've frozen, so they buy it twice.

## What Changes
- A Freezer screen showing all the user's frozen food
- Not included: use-by dates
`;

const SPEC = `## ADDED Requirements

### Requirement: See what's in the freezer
The user SHALL see all their frozen food on one screen.

#### Scenario: Empty freezer
- **WHEN** the user opens Freezer
- **THEN** they see it's empty and a way to add food
`;

const TICKET = `Spec: Freezer

**Type:** spec

## Purpose
Add new spec to the repository.

## Acceptance criteria
- [ ] The proposal is at \`openspec/changes/add-freezer/proposal.md\`, word for word as below
- [ ] The spec is at \`openspec/changes/add-freezer/specs/freezer/spec.md\`, word for word as below
- [ ] The OpenSpec format check passes

## Proposal
\`\`\`markdown
${PROPOSAL}\`\`\`

## Spec
\`\`\`markdown
${SPEC}\`\`\`
`;

const CHANGE = { proposalPath: "openspec/changes/add-freezer/proposal.md", specPath: "openspec/changes/add-freezer/specs/freezer/spec.md", proposal: PROPOSAL, spec: SPEC };

const DESIGN = `Design: Freezer

**Type:** design

## Purpose
Design the screens for a spec.

## Blocked by
#<spec ticket> Spec: Freezer

## Spec
\`openspec/changes/add-freezer/specs/freezer/spec.md\`

## Acceptance criteria
- [ ] Every scenario in the spec is covered by a screen
- [ ] The screens follow the design system, or the additions are approved
- [ ] The approved screens are on the design map
`;

const check = (text, expected = TICKET) => formatProblems("spec.md", text, expected);

test("the spec ticket has the agreed format", () => assert.equal(specTicket(CHANGE), TICKET));

test("the design ticket has the agreed format", () => assert.equal(designTicket(CHANGE), DESIGN));

test("a spec with a code block in it stays whole inside its ticket", () => {
  const ticket = specTicket({ ...CHANGE, spec: `${SPEC}\n\`\`\`\n## Not a section\n\`\`\`\n` });
  assert.match(ticket, /## Spec\n````markdown\n/);
  assert.deepEqual(check(ticket, ticket), []);
});

test("a ticket in the format passes, with Windows line endings too", () => {
  assert.deepEqual(check(TICKET), []);
  assert.deepEqual(check(TICKET.replace(/\n/g, "\r\n")), []);
});

test("a missing section and an added one are both named", () => {
  const problems = check(TICKET.replace("## Acceptance criteria", "## Done when"));
  assert.deepEqual(problems, ['spec.md is missing "## Acceptance criteria".', 'spec.md has a section the format doesn\'t: "## Done when".']);
});

test("sections in another order, or twice, are refused", () => {
  const purpose = "## Purpose\nAdd new spec to the repository.\n\n";
  assert.match(check(TICKET.replace(purpose, "").replace("## Spec\n", `${purpose}## Spec\n`)).join(), /wrong order or twice/);
  assert.match(check(TICKET.replace(purpose, purpose + purpose)).join(), /wrong order or twice/);
});

test("different words are refused, in the fixed parts and in the spec", () => {
  assert.match(check(TICKET.replace("Add new spec to", "Put a spec in")).join(), /differs in "## Purpose"/);
  assert.match(check(TICKET.replace("all their frozen food", "some food")).join(), /differs in "## Spec"/);
  assert.match(check(TICKET.replace("Spec: Freezer", "Freezer")).join(), /differs in "the title and type"/);
});

test("the design ticket may name the spec ticket by number, and nothing else", () => {
  assert.deepEqual(check(DESIGN.replace("#<spec ticket>", "#12"), DESIGN), []);
  assert.match(check(DESIGN.replace("#<spec ticket> Spec: Freezer", "None"), DESIGN).join(), /differs in "## Blocked by"/);
});

test("a proposal needs a real title and its two sections, and each scenario a WHEN and a THEN", () => {
  const problems = (over) => specProblems({ ...CHANGE, ...over }).join();
  assert.equal(problems({}), "");
  assert.match(problems({ proposal: PROPOSAL.replace("# Freezer", "# Proposal") }), /needs a title/);
  assert.match(problems({ proposal: `${PROPOSAL}\n## Open Questions\n- Offline?\n` }), /sections must be "## Why" then "## What Changes", and nothing else/);
  assert.match(problems({ proposal: "# Freezer\n\n## Why\n\n## What Changes\n- A screen\n" }), /"## Why" is empty/);
  assert.equal(problems({ spec: SPEC.replace(/- \*\*THEN.*\n/, "") }), 'Scenario "Empty freezer" has no THEN step.');
});

function repoWithSpec(folder, contract) {
  const repo = mkdtempSync(join(tmpdir(), "botalot-spec-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  const change = join(repo, folder, "changes/add-freezer");
  mkdirSync(join(change, "specs/freezer"), { recursive: true });
  writeFileSync(join(change, "proposal.md"), PROPOSAL);
  writeFileSync(join(change, "specs/freezer/spec.md"), SPEC);
  if (contract) {
    mkdirSync(join(repo, ".factory"));
    writeFileSync(join(repo, ".factory/contract.json"), JSON.stringify(contract));
  }
  const bin = fileURLToPath(new URL("../bin/botalot.mjs", import.meta.url));
  // Stands in for OpenSpec: passes when the change is where OpenSpec looks for it, and repeats what the spec says.
  writeFileSync(join(repo, "openspec.mjs"), 'import { readFileSync } from "node:fs";\nconsole.log(readFileSync(`openspec/changes/${process.argv[3]}/specs/freezer/spec.md`, "utf8"));\n');
  const env = { ...process.env, BOTALOT_OPENSPEC_CMD: JSON.stringify(["node", JSON.stringify(join(repo, "openspec.mjs"))]) };
  return { repo, change, run: (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: repo, encoding: "utf8", env }) };
}

test("spec-tickets writes drafts that check-tickets passes, until one is changed or added", () => {
  const { repo, run } = repoWithSpec("openspec");
  assert.equal(run("spec-tickets", "add-freezer", "one").status, 0);
  assert.equal(readFileSync(join(repo, "one/spec.md"), "utf8"), TICKET);
  assert.match(run("check-tickets", "add-freezer", "one").stdout, /1 draft ticket/);

  const both = run("spec-tickets", "add-freezer", "two", "--design");
  assert.equal(both.status, 0, both.stderr);
  assert.equal(readFileSync(join(repo, "two/design.md"), "utf8"), DESIGN);
  assert.match(run("check-tickets", "add-freezer", "two").stdout, /2 draft ticket/);

  writeFileSync(join(repo, "two/build-it.md"), "Build it\n");
  const extra = run("check-tickets", "add-freezer", "two");
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /build-it\.md is neither/);
  assert.match(run("check-tickets", "../add-freezer", "two").stderr, /is not a change/);
  rmSync(repo, { recursive: true, force: true });
});

test("a change with two specs is refused, since a spec ticket adds one", () => {
  const { repo, change, run } = repoWithSpec("openspec");
  mkdirSync(join(change, "specs/shopping"));
  writeFileSync(join(change, "specs/shopping/spec.md"), SPEC);
  assert.match(run("spec-tickets", "add-freezer", "out").stderr, /must hold one <area>\/spec\.md, and it has 2/);
  rmSync(repo, { recursive: true, force: true });
});

test("check-spec refuses a change OpenSpec says could never be merged in", () => {
  const { repo, change, run } = repoWithSpec("openspec");
  assert.match(run("check-spec", "add-freezer").stdout, /openspec\/changes\/add-freezer\/specs\/freezer\/spec\.md passes/);
  writeFileSync(join(change, "specs/freezer/spec.md"), `${SPEC}\nArchive would refuse this delta\n`);
  assert.equal(run("check-spec", "add-freezer").status, 1);
  rmSync(repo, { recursive: true, force: true });
});

test("a repo's contract can keep its openspec folder somewhere else, but not outside the repo", () => {
  const moved = repoWithSpec("docs/openspec", { openspec: "docs/openspec" });
  const checked = moved.run("check-spec", "add-freezer");
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(moved.run("spec-tickets", "add-freezer", "out", "--design").status, 0);
  for (const file of ["spec.md", "design.md"]) assert.match(readFileSync(join(moved.repo, "out", file), "utf8"), /`docs\/openspec\/changes\/add-freezer\/specs\/freezer\/spec\.md`/);
  assert.equal(moved.run("check-tickets", "add-freezer", "out").status, 0);

  const plain = repoWithSpec("openspec", { stacks: [] });
  assert.equal(plain.run("check-spec", "add-freezer").status, 0);
  const outside = repoWithSpec("openspec", { openspec: "../openspec" });
  assert.match(outside.run("check-spec", "add-freezer").stderr, /"openspec" must be a folder inside the repo/);
  for (const { repo } of [moved, plain, outside]) rmSync(repo, { recursive: true, force: true });
});
