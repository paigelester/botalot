import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { designTicket, formatProblems, specProblems, specTicket } from "../cli/lib/specs.mjs";

const SPEC = `# Freezer

## Purpose
People forget what they've frozen, so they buy it twice.

## Requirements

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
- [ ] The spec is at \`openspec/specs/freezer/spec.md\`, word for word as below
- [ ] The OpenSpec format check passes

## Spec
\`\`\`markdown
${SPEC}\`\`\`
`;

const DESIGN = `Design: Freezer

**Type:** design

## Purpose
Design the screens for a spec.

## Blocked by
#<spec ticket> Spec: Freezer

## Spec
\`openspec/specs/freezer/spec.md\`

## Acceptance criteria
- [ ] Every scenario in the spec is covered by a screen
- [ ] The screens follow the design system, or the additions are approved
- [ ] The approved screens are on the design map
`;

const check = (text, expected = TICKET) => formatProblems("spec.md", text, expected);

test("the spec ticket has the agreed format", () => assert.equal(specTicket("openspec/specs/freezer/spec.md", SPEC), TICKET));

test("the design ticket has the agreed format", () => assert.equal(designTicket("openspec/specs/freezer/spec.md", SPEC), DESIGN));

test("a spec with a code block in it stays whole inside its ticket", () => {
  const ticket = specTicket("openspec/specs/freezer/spec.md", `${SPEC}\n\`\`\`\n## Not a section\n\`\`\`\n`);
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

test("a spec needs a title, and each scenario a WHEN and a THEN", () => {
  assert.deepEqual(specProblems(SPEC), []);
  assert.match(specProblems(SPEC.replace("# Freezer\n", "")).join(), /no title/);
  assert.deepEqual(specProblems(SPEC.replace(/- \*\*THEN.*\n/, "")), ['Scenario "Empty freezer" has no THEN step.']);
});

function repoWithSpec(folder, contract) {
  const repo = mkdtempSync(join(tmpdir(), "botalot-spec-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  mkdirSync(join(repo, folder, "freezer"), { recursive: true });
  writeFileSync(join(repo, folder, "freezer/spec.md"), SPEC);
  if (contract) {
    mkdirSync(join(repo, ".factory"));
    writeFileSync(join(repo, ".factory/contract.json"), JSON.stringify(contract));
  }
  const bin = fileURLToPath(new URL("../bin/botalot.mjs", import.meta.url));
  // Stands in for OpenSpec: passes when the spec is where OpenSpec looks for it.
  writeFileSync(join(repo, "openspec.mjs"), 'import { existsSync } from "node:fs";\nprocess.exit(existsSync(`openspec/specs/${process.argv[3]}/spec.md`) ? 0 : 1);\n');
  const env = { ...process.env, BOTALOT_OPENSPEC_CMD: JSON.stringify(["node", JSON.stringify(join(repo, "openspec.mjs"))]) };
  return { repo, run: (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: repo, encoding: "utf8", env }) };
}

test("spec-tickets writes drafts that check-tickets passes, until one is changed or added", () => {
  const { repo, run } = repoWithSpec("openspec/specs");
  assert.equal(run("spec-tickets", "freezer", "one").status, 0);
  assert.match(run("check-tickets", "freezer", "one").stdout, /1 draft ticket/);

  const both = run("spec-tickets", "freezer", "two", "--design");
  assert.equal(both.status, 0, both.stderr);
  assert.equal(readFileSync(join(repo, "two/design.md"), "utf8"), DESIGN);
  assert.match(run("check-tickets", "freezer", "two").stdout, /2 draft ticket/);

  writeFileSync(join(repo, "two/build-it.md"), "Build it\n");
  const extra = run("check-tickets", "freezer", "two");
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /build-it\.md is neither/);
  assert.equal(run("check-tickets", "../freezer", "two").status, 1);
  rmSync(repo, { recursive: true, force: true });
});

test("a repo's contract can keep its specs in another folder", () => {
  const { repo, run } = repoWithSpec("docs/specs", { specs: "docs/specs" });
  const checked = run("check-spec", "freezer");
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /docs\/specs\/freezer\/spec\.md passes/);
  assert.equal(run("spec-tickets", "freezer", "out", "--design").status, 0);
  for (const file of ["spec.md", "design.md"]) assert.match(readFileSync(join(repo, "out", file), "utf8"), /`docs\/specs\/freezer\/spec\.md`/);
  assert.equal(run("check-tickets", "freezer", "out").status, 0);
  rmSync(repo, { recursive: true, force: true });
});

test("a contract that doesn't name a spec folder uses openspec/specs, and a folder outside the repo is refused", () => {
  const plain = repoWithSpec("openspec/specs", { stacks: [] });
  assert.match(plain.run("check-spec", "freezer").stdout, /openspec\/specs\/freezer\/spec\.md passes/);
  const outside = repoWithSpec("openspec/specs", { specs: "../specs" });
  assert.match(outside.run("check-spec", "freezer").stderr, /"specs" must be a folder inside the repo/);
  for (const { repo } of [plain, outside]) rmSync(repo, { recursive: true, force: true });
});
