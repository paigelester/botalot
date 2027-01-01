import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { matchProblems, openQuestions, specCriteria } from "../cli/lib/specs.mjs";

const SPEC = `## ADDED Requirements

### Requirement: The user can use up food
The user SHALL be able to take one off an item.

#### Scenario: The user takes one
- **WHEN** the user has 5 carrots
- **AND** taps minus
- **THEN** the user sees
  4 carrots

#### Scenario: The user takes the last one
- **WHEN** the user has 1 soup and taps minus
- **THEN** the user sees Gone
`;
const ONE = "**The user takes one**: WHEN the user has 5 carrots AND taps minus THEN the user sees 4 carrots";
const LAST = "**The user takes the last one**: WHEN the user has 1 soup and taps minus THEN the user sees Gone";

const draft = (file, ...criteria) => ({ file, text: `# Use up food\n\n**Spec:** openspec/changes/add-freezer\n\n## Acceptance criteria\n${criteria.map((c) => `- [ ] ${c}`).join("\n")}\n\n## Risk\nlow\n` });
const check = (drafts, over = {}) => matchProblems({ change: "add-freezer", proposal: "# Proposal\n", specs: [SPEC], drafts, ...over }).problems;

test("each scenario becomes one criterion, with its steps in order and wrapped lines joined", () => {
  assert.deepEqual(specCriteria(SPEC), { criteria: [ONE, LAST], problems: [] });
});

test("a removed requirement is a criterion, and a renamed one is not", () => {
  const spec = "## REMOVED Requirements\n\n### Requirement: The user can export\n**Reason**: unused\n\n## RENAMED Requirements\n- FROM: `### Requirement: A`\n- TO: `### Requirement: B`\n";
  assert.deepEqual(specCriteria(spec).criteria, ["**Removed**: The user can export"]);
});

test("a scenario with no steps is a problem", () => {
  assert.match(specCriteria("#### Scenario: The user waits\n").problems[0], /"The user waits" has no WHEN/);
});

test("tickets that carry every scenario once, word for word, pass", () => {
  assert.deepEqual(check([draft("1.md", ONE), draft("2.md", LAST)]), []);
});

test("a scenario no ticket has is named", () => {
  assert.deepEqual(check([draft("1.md", ONE)]), [`No ticket has: - [ ] ${LAST}`]);
});

test("a criterion the spec doesn't have is refused", () => {
  assert.match(check([draft("1.md", ONE, LAST, "It loads fast")]).join(), /1\.md asks for something the spec doesn't say.*It loads fast/);
});

test("a criterion that is not a checkbox is still refused when the spec doesn't have it", () => {
  const sneaky = draft("1.md", ONE, LAST);
  sneaky.text = sneaky.text.replace("## Acceptance criteria\n", "## Acceptance criteria\nIt also works offline.\n");
  assert.match(check([sneaky]).join(), /It also works offline/);
});

test("a scenario in two tickets is refused", () => {
  assert.match(check([draft("1.md", ONE, LAST), draft("2.md", LAST)]).join(), /More than one ticket has \(1\.md, 2\.md\)/);
});

test("a ticket needs a title, a link to its spec and criteria", () => {
  const problems = check([draft("1.md", ONE, LAST), { file: "2.md", text: "Nothing here" }]).join("\n");
  assert.match(problems, /2\.md has no title/);
  assert.match(problems, /2\.md doesn't link to its spec/);
  assert.match(problems, /2\.md has no acceptance criteria/);
});

test("a parent passes without criteria of its own", () => {
  const parent = { file: "0.md", text: "# Freezer\n\n**Spec:** openspec/changes/add-freezer\n\n## Children\n- [ ] 1.md\n" };
  assert.deepEqual(check([parent, draft("1.md", ONE, LAST)]), []);
});

test("open questions in the proposal stop the tickets, and None does not", () => {
  const proposal = "# Proposal\n\n## Open Questions\n\n- What happens offline?\n";
  assert.match(check([draft("1.md", ONE, LAST)], { proposal }).join(), /still has open questions/);
  assert.equal(openQuestions("## Open Questions\n\nNone.\n\n## Impact\n- x\n"), null);
  assert.equal(openQuestions("## Why\nx\n"), null);
});

test("check-tickets exits 0 on a match and 1 with the reasons on a mismatch", () => {
  const repo = mkdtempSync(join(tmpdir(), "botalot-spec-"));
  const write = (path, text) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  spawnSync("git", ["init", "-q"], { cwd: repo });
  write("openspec/changes/add-freezer/proposal.md", "# Proposal\n");
  write("openspec/changes/add-freezer/specs/freezer/spec.md", SPEC);
  write("drafts/1.md", draft("1.md", ONE).text);
  const bin = fileURLToPath(new URL("../bin/botalot.mjs", import.meta.url));
  const run = () => spawnSync(process.execPath, [bin, "check-tickets", "add-freezer", "drafts"], { cwd: repo, encoding: "utf8" });

  const short = run();
  assert.equal(short.status, 1);
  assert.match(short.stderr, /No ticket has: - \[ \] \*\*The user takes the last one/);
  write("drafts/2.md", draft("2.md", LAST).text);
  const full = run();
  assert.equal(full.status, 0, full.stderr);
  assert.match(full.stdout, /2 draft ticket\(s\) match the spec/);
});
