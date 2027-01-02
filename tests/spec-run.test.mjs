import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gate } from "../hooks/spec-gate.mjs";
import { setupRepo } from "../cli/lib/setup.mjs";
import { specFolder } from "../cli/lib/spec-start.mjs";
import { syncTypes } from "../cli/lib/tickets.mjs";
import { makeWorld } from "./helpers.mjs";

const bin = fileURLToPath(new URL("../bin/botalot.mjs", import.meta.url));
const CLEAR = { output: { findings: [] } };
const VAGUE = { output: { findings: [{ file: "spec.md", kind: "vague", words: "quickly", problem: "No measure.", fix: "How fast?" }] } };
const PROPOSAL = "# Freezer\n\n## Why\nPeople forget what they've frozen, so they buy it twice.\n\n## What Changes\n- A Freezer screen showing all the user's frozen food\n";
const SPEC = "## ADDED Requirements\n\n### Requirement: See what's in the freezer\nThe user SHALL see all their frozen food on one screen.\n\n#### Scenario: Empty freezer\n- **WHEN** the user opens Freezer\n- **THEN** they see it's empty and a way to add food\n";

/** A world with the commands run as the real program, GitHub's types in place, and the fresh Claude's answers queued. */
function specWorld({ looks = [], folder = "openspec", gh = {}, contract = {} } = {}) {
  const world = makeWorld({ agent: { "fresh-look": looks }, contract: { workflows: ["spec"], openspecLocation: "openspec", stacks: undefined, commands: undefined, ...contract } });
  {
    mkdirSync(join(world.repo, folder, "changes"), { recursive: true });
    world.write(`${folder}/changes/.gitkeep`, "");
    world.git("add", "-A");
    world.git("commit", "-q", "-m", "chore: openspec");
    world.git("push", "-q");
  }
  const setGh = (over) => writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify({ ...world.gh(), ...over }));
  setGh({ types: ["Bug", "Spec", "Design"], labels: ["factory:refined", "factory:new"].map((name) => ({ name, color: "ededed", description: "" })), ...gh });
  // Stands in for OpenSpec: fails a change it can't find or that says BROKEN, as the real one reports it.
  const openspec = join(world.root, "openspec.mjs");
  writeFileSync(openspec, 'import { readFileSync } from "node:fs";\nconst dir = `openspec/changes/${process.argv[3]}/specs/freezer/spec.md`;\nconst text = readFileSync(dir, "utf8");\nif (text.includes("CRASH")) process.exit(1);\nif (text.includes("BROKEN")) { console.log("Change has issues"); process.exit(1); }\nconsole.log(text.includes("ORPHAN") ? "Archive would refuse this delta" : "valid");\n');
  process.env.BOTALOT_OPENSPEC_CMD = JSON.stringify(["node", JSON.stringify(openspec)]);
  const dir = `${folder}/changes/add-freezer`;
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: world.repo, encoding: "utf8" });
  return {
    ...world,
    setGh,
    run,
    dir,
    ok: (...args) => {
      const r = run(...args);
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    },
    refused: (...args) => {
      const r = run(...args);
      assert.equal(r.status, 1, r.stdout);
      return r.stderr;
    },
    start: () => run("spec", "create", "add-freezer", "freezer", "Freezer"),
    fill: ({ proposal = PROPOSAL, spec = SPEC } = {}) => {
      world.write(`${dir}/proposal.md`, proposal);
      world.write(`${dir}/specs/freezer/spec.md`, spec);
    },
    created: () => Object.values(world.gh().issues).filter((i) => i.type)
  };
}

test("the whole workflow: create, fill in, check, approve, file", () => {
  const w = specWorld({ looks: [CLEAR] });
  w.start();
  w.fill();
  assert.match(w.ok("spec", "check", "add-freezer"), /checks pass[\s\S]*Next: .*spec approve add-freezer/);
  assert.match(w.ok("spec", "approve", "add-freezer", "--design"), /Spec: Freezer[\s\S]*Design: Freezer[\s\S]*spec file add-freezer/);
  assert.match(w.ok("spec", "file", "add-freezer"), /issues\/13[\s\S]*/);

  const [spec, design] = w.created();
  assert.deepEqual([spec.title, spec.type, spec.labels], ["Spec: Freezer", "Spec", ["factory:refined"]]);
  assert.ok(spec.body.startsWith("## Purpose\nAdd new spec to the repository.\n"));
  assert.ok(spec.body.includes(PROPOSAL.trim()) && spec.body.includes(SPEC.trim()));
  assert.deepEqual([design.title, design.type, design.labels], ["Design: Freezer", "Design", ["factory:new"]]);
  assert.match(design.body, /## Blocked by\n#13 Spec: Freezer\n/);

  const [{ prompt, settings }] = w.prompts();
  assert.match(prompt, /You check a spec[\s\S]*openspec\/changes\/add-freezer\//);
  assert.deepEqual(settings.permissions.allow, ["Read", "Grep", "Glob"]);
  assert.match(w.ok("spec", "status", "add-freezer"), /^Done/);
  assert.match(w.refused("spec", "check", "add-freezer"), /already on GitHub/);
});

test("create makes files whose blanks the check refuses, and never writes over a change", () => {
  const w = specWorld();
  w.start();
  assert.match(w.refused("spec", "check", "add-freezer"), /format check failed, round 1 of 3[\s\S]*<what they see> still needs filling in/);
  assert.equal(w.prompts().length, 0);
  assert.match(w.start().stderr, /already exists/);
  assert.match(w.refused("spec", "create", "../x", "freezer", "Freezer"), /can't name the change/);
});

test("create says how to change a spec that is already built", () => {
  const w = specWorld();
  mkdirSync(join(w.repo, "openspec/specs/freezer"), { recursive: true });
  w.write("openspec/specs/freezer/spec.md", "# Freezer\n");
  assert.match(w.start().stdout, /MODIFIED Requirements/);
});

test("nothing is approved before the checks pass, or after the files change", () => {
  const w = specWorld({ looks: [CLEAR] });
  w.start();
  w.fill();
  assert.match(w.refused("spec", "approve", "add-freezer"), /haven't passed the checks/);
  w.ok("spec", "check", "add-freezer");
  w.fill({ spec: SPEC.replace("one screen", "two screens") });
  assert.match(w.refused("spec", "approve", "add-freezer"), /haven't passed the checks as they are now/);
});

test("after three failed rounds it stops, and the human can leave what is left or allow three more", () => {
  const w = specWorld({ looks: [VAGUE, VAGUE, VAGUE, CLEAR] });
  w.start();
  w.fill();
  assert.match(w.refused("spec", "check", "add-freezer"), /content check failed, round 1 of 3[\s\S]*"quickly"/);
  assert.match(w.refused("spec", "approve", "add-freezer"), /haven't passed/);
  w.refused("spec", "check", "add-freezer");
  assert.match(w.refused("spec", "check", "add-freezer"), /failed 3 times, so stop here[\s\S]*spec retry add-freezer[\s\S]*approve it as it is/);
  assert.match(w.refused("spec", "check", "add-freezer"), /stop here/);
  assert.equal(w.prompts().length, 3);
  assert.match(w.ok("spec", "approve", "add-freezer"), /Approved/);
  w.ok("spec", "retry", "add-freezer");
  w.ok("spec", "check", "add-freezer");
});

test("a format failure after three rounds can't be left as it is", () => {
  const w = specWorld();
  w.start();
  w.fill({ spec: `${SPEC}\nBROKEN\n` });
  for (let i = 0; i < 2; i++) assert.match(w.refused("spec", "check", "add-freezer"), /format check failed/);
  assert.doesNotMatch(w.refused("spec", "check", "add-freezer"), /approve it as it is/);
  assert.match(w.refused("spec", "approve", "add-freezer"), /haven't passed/);
});

test("a check that can't run uses up no round", () => {
  const w = specWorld({ looks: [] });
  w.start();
  w.fill();
  assert.match(w.refused("spec", "check", "add-freezer"), /content check could not run/);
  w.fill({ spec: `${SPEC}\nCRASH\n` });
  assert.match(w.refused("spec", "check", "add-freezer"), /format check could not run/);
  assert.match(w.ok("spec", "status", "add-freezer"), /0 of 3 rounds used/);
});

test("check-spec refuses a change OpenSpec says could never be merged in", () => {
  const w = specWorld();
  w.start();
  w.fill();
  assert.match(w.ok("check-spec", "add-freezer"), /passes/);
  w.fill({ spec: `${SPEC}\nORPHAN\n` });
  w.refused("check-spec", "add-freezer");
});

test("filing refuses a ticket that was edited, a type GitHub lacks, and anything unapproved", () => {
  const w = specWorld({ looks: [CLEAR], gh: { types: ["Bug"] } });
  w.start();
  w.fill();
  w.ok("spec", "check", "add-freezer");
  assert.match(w.refused("spec", "file", "add-freezer"), /aren't approved/);
  w.ok("spec", "approve", "add-freezer");
  assert.match(w.refused("spec", "file", "add-freezer"), /no Spec issue type[\s\S]*botalot types --fix/);

  w.setGh({ types: ["Spec"] });
  const specs = join(process.env.BOTALOT_HOME, "specs");
  const draft = join(specs, readdirSync(specs)[0], "tickets", "spec.md");
  writeFileSync(draft, readFileSync(draft, "utf8").replace("## Proposal", "## Notes"));
  assert.match(w.refused("spec", "file", "add-freezer"), /Nothing was filed[\s\S]*missing "## Proposal"/);
  assert.equal(w.created().length, 0);
});

test("if the design ticket fails, filing again doesn't file the spec ticket twice", () => {
  const w = specWorld({ looks: [CLEAR], gh: { refuseIssue: "Design" } });
  w.start();
  w.fill();
  w.ok("spec", "check", "add-freezer");
  w.ok("spec", "approve", "add-freezer", "--design");
  w.refused("spec", "file", "add-freezer");
  w.setGh({ refuseIssue: null });
  w.ok("spec", "file", "add-freezer");
  assert.deepEqual(w.created().map((i) => i.type), ["Spec", "Design"]);
});

test("a repo can keep its openspec folder somewhere else, but not outside the repo", () => {
  const w = specWorld({ looks: [CLEAR], folder: "docs/openspec", contract: { openspecLocation: "docs/openspec" } });
  w.start();
  w.fill();
  w.ok("spec", "check", "add-freezer");
  w.ok("spec", "approve", "add-freezer");
  w.ok("spec", "file", "add-freezer");
  assert.match(w.created()[0].body, /`docs\/openspec\/changes\/add-freezer\/proposal\.md`/);
  const outside = specWorld({ contract: { openspecLocation: "../openspec" } });
  assert.match(outside.start().stderr, /"openspecLocation" must be a folder inside the repo/);
});

test("the missing issue types are made on the repo's owner, a person or an organisation", () => {
  const person = specWorld({ gh: { types: ["Spec"] } });
  assert.deepEqual(syncTypes(person.repo), { missing: ["Design"], set: [] });
  assert.deepEqual(syncTypes(person.repo, { fix: true }).set, ["Design"]);
  assert.equal(person.gh().typesMadeOn, "user/issue-types");

  const org = specWorld({ gh: { types: [], owner: { login: "siblings", type: "Organization" } } });
  assert.deepEqual(syncTypes(org.repo, { fix: true }).set, ["Spec", "Design"]);
  assert.equal(org.gh().typesMadeOn, "orgs/siblings/issue-types");

  const other = specWorld({ gh: { types: [], owner: { login: "sam", type: "User" } } });
  assert.throws(() => syncTypes(other.repo, { fix: true }), /belong to sam, and `gh` is signed in as paige/);
  assert.equal(other.gh().types.length, 0);
});

test("setup says how to get permission for the types", () => {
  const w = specWorld({ gh: { types: [], refuseTypes: true, owner: { login: "siblings", type: "Organization" } } });
  const { ok, lines } = setupRepo(w.repo);
  assert.equal(ok, false);
  assert.match(lines.join("\n"), /admin of siblings\. To give `gh` permission: gh auth refresh -h github\.com -s admin:org\nThen run setup again/);
});

test("the hook puts approvals to the human, lets the other steps run, and leaves all else alone", () => {
  const cli = `node "${dirname(bin)}/../skills/write-spec/../../bin/botalot.mjs"`;
  assert.deepEqual(gate(`${cli} spec approve add-freezer --design`), { decision: "ask", reason: 'Approve the proposal and spec for "add-freezer", with a design ticket too?' });
  assert.equal(gate(`cd x && ${cli} spec "file" add-freezer`).decision, "ask");
  assert.equal(gate("npx botalot spec retry add-freezer").decision, "ask");
  assert.equal(gate(`${cli} spec create add-freezer freezer "Use up food"`).decision, "allow");
  assert.equal(gate(`${cli} spec check add-freezer`).decision, "allow");
  for (const command of ["npm test", `${cli} spec check x && rm -rf y`, `${cli} spec create a b "$(rm y)"`, `${cli} spec check x > y`, `${cli} spec check x\nrm y`, 'node "/tmp/bin/botalot.mjs" spec check x', `${cli} stop 1`]) assert.equal(gate(command), null, command);

  const hook = fileURLToPath(new URL("../hooks/spec-gate.mjs", import.meta.url));
  const out = spawnSync(process.execPath, [hook], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command: `${cli} spec file add-freezer` } }), encoding: "utf8" });
  assert.deepEqual(JSON.parse(out.stdout).hookSpecificOutput, { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: 'Put the tickets for "add-freezer" on GitHub?' });
});

test("no spec starts until the repo is set up, its contract passes and it is merged", () => {
  const w = specWorld();
  const check = () => w.run("start", "spec", "--check");
  assert.equal(check().status, 0);

  const contract = readFileSync(join(w.repo, ".factory/contract.json"), "utf8");
  w.git("rm", "-q", "-r", ".factory");
  w.git("commit", "-q", "-m", "chore: no contract");
  w.git("push", "-q");
  assert.match(check().stderr, /^Set up this repo first, and merge the pull request it opens\. In the app: Realms, then Set up\. In a terminal, in this repo: botalot setup\./);
  assert.match(w.refused("start", "spec"), /Set up this repo first/);
  assert.match(w.start().stderr, /isn't set up[\s\S]*contract\.json is missing/);
  assert.ok(!existsSync(join(w.root, "site-worktrees")));

  mkdirSync(join(w.repo, ".factory"));
  w.write(".factory/contract.json", contract.replace("openspecLocation", "elsewhere"));
  assert.match(check().stderr, /setup isn't finished[\s\S]*needs "openspecLocation"/);
  w.write(".factory/contract.json", contract.replace('"openspecLocation": "openspec"', '"openspecLocation": "docs/openspec"'));
  assert.match(check().stderr, /OpenSpec folder "docs\/openspec" isn't in this repo/);
  w.write(".factory/contract.json", contract);
  assert.match(check().stderr, /isn't on origin\/main yet\. Merge the setup pull request/);
  w.git("add", "-A");
  w.git("commit", "-q", "-m", "chore: contract");
  w.git("push", "-q");
  assert.equal(check().status, 0);
});

test("start spec opens Claude on the workflow, in a new branch and folder, and carries on in one it made", () => {
  const w = specWorld();
  const claude = join(w.root, "claude.mjs");
  writeFileSync(claude, "console.log(JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));\n");
  process.env.BOTALOT_AGENT_CMD = JSON.stringify([process.execPath, claude]);
  const said = JSON.parse(w.ok("start", "spec").trim().split("\n").pop());
  assert.match(said.cwd.replaceAll("\\", "/"), /site-worktrees\/spec-draft-1$/);
  assert.equal(said.args[0], "--plugin-dir");
  assert.ok(existsSync(join(said.args[1], ".claude-plugin", "plugin.json")));
  assert.equal(said.args[2], "/botalot:write-spec");
  assert.equal(specFolder(said.cwd).made, false);
  assert.match(specFolder(w.repo).folder, /spec-draft-2$/);
});
