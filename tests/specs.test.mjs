import assert from "node:assert/strict";
import { test } from "node:test";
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
  assert.match(check(TICKET.replace("Spec: Freezer", "Freezer")).join(), /differs in "the title"/);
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
