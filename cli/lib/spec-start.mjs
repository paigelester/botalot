// Starting the spec workflow from a terminal: the same session the app summons, in a folder of its own.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { CONTRACT_FILE, checkContract, checkContractText, readContract } from "./contract.mjs";
import { toolCommand } from "./exec.mjs";
import { currentBranch, defaultRef, git, hasFolder, mainCheckout, tryGit } from "./git.mjs";
import { BRAIN } from "./paths.mjs";

const SET_UP = "In the app: Realms, then Set up. In a terminal, in this repo: botalot setup.";
const inSpecFolder = (repo) => currentBranch(repo).startsWith("spec/");
const exists = (repo, ref) => tryGit(repo, "rev-parse", "--verify", "--quiet", ref).code === 0;

/** What a spec's branch starts from: the newest default branch, or what is checked out when git knows none. */
function startPoint(main) {
  const ref = defaultRef(main, readContract(main).contract);
  return exists(main, ref) ? ref : "HEAD";
}

/**
 * Refuse unless the repo is set up: its contract passes, and is on the branch a spec starts from. One that is only
 * on disk would be missing from the spec's own folder.
 */
export function requireSetup(repo) {
  const failing = (problems) => new Error(`This repo's setup isn't finished, so a spec can't start. Fix this in ${CONTRACT_FILE}:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  const main = mainCheckout(repo);
  const here = checkContract(inSpecFolder(repo) ? repo : main, "spec");
  if (!inSpecFolder(repo)) tryGit(main, "fetch", "origin");
  const from = inSpecFolder(repo) ? null : startPoint(main);
  const committed = from && tryGit(main, "show", `${from}:${CONTRACT_FILE}`);
  if (committed?.code === 0) {
    const { problems } = checkContractText(committed.stdout, (folder) => hasFolder(main, from, folder), "spec");
    if (problems.length) throw failing(problems);
    return;
  }
  if (!existsSync(join(inSpecFolder(repo) ? repo : main, CONTRACT_FILE))) throw new Error(`Set up this repo first, and merge the pull request it opens. ${SET_UP}`);
  if (here.problems.length) throw failing(here.problems);
  if (from) throw new Error(`${CONTRACT_FILE} isn't on ${from} yet. Merge the setup pull request, then start the spec again. If there is none, set up opens one. ${SET_UP}`);
}

/** A new branch and folder for a spec, from the newest default branch. Inside one already, that one is used. */
export function specFolder(repo) {
  if (inSpecFolder(repo)) return { folder: repo, made: false };
  const main = mainCheckout(repo);
  const folderFor = (n) => join(dirname(main), `${basename(main)}-worktrees`, `spec-draft-${n}`);
  let n = 1;
  while (existsSync(folderFor(n)) || exists(main, `refs/heads/spec/draft-${n}`)) n++;
  git(main, "worktree", "add", "--no-track", "-b", `spec/draft-${n}`, folderFor(n), startPoint(main));
  return { folder: folderFor(n), made: true };
}

/** Open Claude in this terminal, already on the spec workflow. Returns its exit code once the human leaves it. */
export function startSpec(repo) {
  requireSetup(repo);
  const { folder, made } = specFolder(repo);
  console.log(made ? `Your spec has its own folder: ${folder}` : `Carrying on in ${folder}`);
  const [program, ...first] = toolCommand("BOTALOT_AGENT_CMD", "claude");
  const result = spawnSync(program, [...first, "--plugin-dir", BRAIN, "/botalot:write-spec"], { cwd: folder, stdio: "inherit" });
  if (result.error) throw new Error(`Could not start Claude Code: ${result.error.message}`);
  return result.status ?? 1;
}
