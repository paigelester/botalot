// Starting the spec workflow from a terminal: the same session the app summons, in a folder of its own.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { readContract } from "./contract.mjs";
import { toolCommand } from "./exec.mjs";
import { currentBranch, defaultRef, git, mainCheckout, tryGit } from "./git.mjs";
import { BRAIN } from "./paths.mjs";

/** A new branch and folder for a spec, from the newest default branch. Inside one already, that one is used. */
export function specFolder(repo) {
  if (currentBranch(repo).startsWith("spec/")) return { folder: repo, made: false };
  const main = mainCheckout(repo);
  tryGit(main, "fetch", "origin");
  const taken = (n) => existsSync(folderFor(n)) || tryGit(main, "rev-parse", "--verify", "--quiet", `refs/heads/spec/draft-${n}`).code === 0;
  const folderFor = (n) => join(dirname(main), `${basename(main)}-worktrees`, `spec-draft-${n}`);
  let n = 1;
  while (taken(n)) n++;
  git(main, "worktree", "add", "--no-track", "-b", `spec/draft-${n}`, folderFor(n), defaultRef(main, readContract(main).contract));
  return { folder: folderFor(n), made: true };
}

/** Open Claude in this terminal, already on the spec workflow. Resolves with its exit code once the human leaves it. */
export function startSpec(repo) {
  const { folder, made } = specFolder(repo);
  console.log(made ? `Your spec has its own folder: ${folder}` : `Carrying on in ${folder}`);
  const [program, ...first] = toolCommand("BOTALOT_AGENT_CMD", "claude");
  const result = spawnSync(program, [...first, "--plugin-dir", BRAIN, "/botalot:write-spec"], { cwd: folder, stdio: "inherit" });
  if (result.error) throw new Error(`Could not start Claude Code: ${result.error.message}`);
  return result.status ?? 1;
}
