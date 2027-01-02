import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkContract } from "../cli/lib/contract.mjs";
import { setupRepo } from "../cli/lib/setup.mjs";
import { BRAIN_VERSION } from "../cli/lib/paths.mjs";
import { makeWorld } from "./helpers.mjs";

const CONTRACT = `{\n  "botalot": "${BRAIN_VERSION}",\n  "workflows": ["spec"],\n  "openspecLocation": "openspec"\n}\n`;

/** A world whose repo has no contract, on GitHub with `types`. */
function bareWorld(types = ["Bug", "Task"], { openspec = true } = {}) {
  const world = makeWorld();
  world.git("rm", "-q", "-r", ".factory");
  if (openspec) {
    mkdirSync(join(world.repo, "openspec/changes"), { recursive: true });
    world.write("openspec/changes/.gitkeep", "");
    world.git("add", "openspec");
  }
  world.git("commit", "-q", "-m", "chore: no contract");
  world.git("push", "-q");
  world.setGh = (over) => writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify({ ...world.gh(), ...over }));
  world.setGh({ types });
  return world;
}

test("setup creates the missing types, and a Task ticket and pull request that adds only the contract", () => {
  const world = bareWorld();
  const { ok, lines } = setupRepo(world.repo);
  const text = lines.join("\n");
  assert.ok(ok, text);

  const gh = world.gh();
  assert.deepEqual(gh.types, ["Bug", "Task", "Spec", "Design"]);
  const ticket = gh.issues[13];
  assert.deepEqual([ticket.title, ticket.type, ticket.labels], ["Set up Botalot", "Task", []]);
  assert.equal(
    ticket.body,
    `## Purpose
Set up Botalot in this repository.

## Acceptance criteria
- [ ] \`.factory/contract.json\` is on the default branch
- [ ] The contract turns on the \`spec\` workflow
- [ ] The contract says where the OpenSpec folder is (\`openspecLocation\`)
- [ ] \`botalot check\` passes
`,
  );
  const [pr] = gh.prs;
  assert.deepEqual([pr.title, pr.base, pr.head], ["chore: set up Botalot", "main", "13-set-up-botalot"]);
  assert.match(pr.body, /`botalot check` passes on it\.\n\nCloses: #13/);
  assert.equal(world.git("log", "-1", "--format=%B", "origin/13-set-up-botalot").trim(), "chore: set up Botalot\n\nCloses: #13");
  assert.match(text, /passes its check\.\nTicket: https:\S+\/13\nPull request: https:\S+\/1\nNext: merge/);

  world.git("fetch", "-q", "origin");
  assert.equal(world.git("diff", "--name-only", "origin/main", "origin/13-set-up-botalot"), ".factory/contract.json");
  assert.equal(world.git("show", "origin/13-set-up-botalot:.factory/contract.json") + "\n", CONTRACT);

  world.git("merge", "-q", "--ff-only", "origin/13-set-up-botalot");
  assert.deepEqual(checkContract(world.repo, "spec").problems, []);
  assert.match(checkContract(world.repo, "implement").problems.join("\n"), /doesn't turn on the "implement" workflow[\s\S]*needs "commands\.verify"/);
  world.git("push", "-q");
  const after = setupRepo(world.repo);
  assert.ok(after.ok);
  assert.match(after.lines.join("\n"), /already on main; left as it is[\s\S]*This repo is set up/);
  assert.equal(world.gh().prs.length, 1);
});

test("setup leaves the checkout alone: its branch, staged work, and files", () => {
  const world = bareWorld();
  world.git("checkout", "-q", "-b", "my-work");
  world.write("staged.txt", "mine\n");
  world.git("add", "staged.txt");
  world.write("loose.txt", "mine\n");
  const look = () => [world.git("status", "--porcelain", "--branch"), world.git("branch"), world.git("rev-parse", "HEAD")];
  const before = look();
  assert.ok(setupRepo(world.repo).ok);
  assert.deepEqual(look(), before);
  assert.ok(!existsSync(join(world.repo, ".factory/contract.json")));
});

test("setup run again makes no second ticket, branch or pull request, and finishes one that stopped halfway", () => {
  const world = bareWorld();
  setupRepo(world.repo);
  assert.match(setupRepo(world.repo).lines.join("\n"), /ticket is already open[\s\S]*pull request is already open/);
  assert.equal(Object.keys(world.gh().issues).length, 2);
  assert.equal(world.gh().prs.length, 1);

  world.setGh({ prs: [] });
  assert.match(setupRepo(world.repo).lines.join("\n"), /ticket is already open[\s\S]*Pull request: https/);
  assert.equal(Object.keys(world.gh().issues).length, 2);
});

test("with no Task type, setup says so and files nothing", () => {
  const world = bareWorld(["Spec", "Design"]);
  const { ok, lines } = setupRepo(world.repo);
  assert.equal(ok, false);
  assert.match(lines.join("\n"), /No ticket or pull request was made, because GitHub's Task issue type is missing or turned off/);
  assert.equal(Object.keys(world.gh().issues).length, 1);
  assert.equal(world.gh().prs.length, 0);
});

test("setup says when the folder has a copy of the contract that would block a pull", () => {
  const world = bareWorld();
  mkdirSync(join(world.repo, ".factory"));
  world.write(".factory/contract.json", CONTRACT);
  assert.match(setupRepo(world.repo).lines.at(-1), /Delete it before you pull/);
  assert.ok(existsSync(join(world.repo, ".factory/contract.json")));
});

test("setup never changes a contract that is there, and says how to turn specs on", () => {
  const world = makeWorld();
  const { ok, lines } = setupRepo(world.repo);
  assert.ok(ok);
  assert.match(lines.join("\n"), /left as it is[\s\S]*add "spec" to its "workflows"/);
  assert.equal(world.gh().prs.length, 0);
  assert.match(checkContract(world.repo, "spec").problems.join(), /doesn't turn on the "spec" workflow/);
});

test("where there is no OpenSpec folder, the same pull request adds an empty one", () => {
  const world = bareWorld(undefined, { openspec: false });
  const { ok, lines } = setupRepo(world.repo);
  assert.equal(ok, true, lines.join("\n"));
  const [pr] = world.gh().prs;
  const files = world.git("diff", "--name-only", "origin/main", `origin/${pr.headRefName ?? pr.head}`).trim().split("\n");
  assert.deepEqual(files, [".factory/contract.json", "openspec/changes/.gitkeep", "openspec/specs/.gitkeep"]);
  assert.match(pr.body, /and an empty `openspec` folder for the specs\. `botalot check` passes on it/);
});

test("when the OpenSpec folder can't be added, setup makes no ticket or pull request", () => {
  const world = bareWorld(undefined, { openspec: false });
  world.write("openspec", "a file, not a folder");
  world.git("add", "-A");
  world.git("commit", "-q", "-m", "chore: file");
  world.git("push", "-q");
  assert.equal(setupRepo(world.repo).ok, false);
  assert.equal(Object.keys(world.gh().issues).length, 1);
  assert.equal(world.gh().prs.length, 0);
});
