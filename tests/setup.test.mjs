import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkContract } from "../cli/lib/contract.mjs";
import { setupRepo } from "../cli/lib/setup.mjs";
import { BRAIN_VERSION } from "../cli/lib/paths.mjs";
import { makeWorld } from "./helpers.mjs";

const read = (world) => readFileSync(join(world.repo, ".factory", "contract.json"), "utf8");

test("setup writes only the spec contract, which passes, and creates the issue types and no labels", () => {
  const world = makeWorld();
  rmSync(join(world.repo, ".factory"), { recursive: true });
  const { ok, lines } = setupRepo(world.repo);

  assert.ok(ok);
  assert.equal(read(world), `{\n  "botalot": "${BRAIN_VERSION}",\n  "workflows": ["spec"],\n  "openspecLocation": "openspec"\n}\n`);
  assert.deepEqual(checkContract(world.repo).problems, []);
  assert.deepEqual(world.gh().types, ["Spec", "Design"]);
  assert.deepEqual(world.gh().labels, []);
  assert.match(lines.join("\n"), /Wrote \.factory\/contract\.json[\s\S]*created on GitHub: Spec, Design[\s\S]*commit \.factory\/contract\.json and merge it/);
});

test("a repo set up only for specs refuses the other workflows until it turns them on with what they need", () => {
  const world = makeWorld();
  rmSync(join(world.repo, ".factory"), { recursive: true });
  setupRepo(world.repo);
  assert.match(checkContract(world.repo, "implement").problems.join("\n"), /doesn't turn on the "implement" workflow[\s\S]*needs "commands\.verify"/);
});

test("setup never changes a contract that is there, and says how to turn specs on", () => {
  const world = makeWorld();
  const before = read(world);
  const { ok, lines } = setupRepo(world.repo);
  assert.ok(ok);
  assert.equal(read(world), before);
  assert.match(lines.join("\n"), /left as it is[\s\S]*add "spec" to its "workflows"/);
  assert.match(checkContract(world.repo, "spec").problems.join(), /doesn't turn on the "spec" workflow/);
});
