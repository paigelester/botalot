// Setting a repo up: a pull request with a contract that turns on the spec workflow, and the issue types its
// tickets use. Nothing is guessed, and every other workflow is turned on by hand once the repo says what that workflow needs.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTRACT_FILE, DEFAULT_OPENSPEC, checkContractText } from "./contract.mjs";
import { must } from "./exec.mjs";
import { defaultBranch, git, mainCheckout, tryGit } from "./git.mjs";
import { BRAIN_VERSION } from "./paths.mjs";
import { createTicket, listTickets, openPr, prForBranch, syncTypes, typeNames } from "./tickets.mjs";

/** The contract every repo starts with. */
const FIRST_CONTRACT = `{
  "botalot": "${BRAIN_VERSION}",
  "workflows": ["spec"],
  "openspecLocation": "${DEFAULT_OPENSPEC}"
}
`;

/** One line saying what happened to the knowledge index. */
export function indexLine({ status, file, why }) {
  if (status === "skipped") return `No knowledge index was written: ${why}.`;
  if (status === "unchanged") return `The knowledge index in ${file} is up to date.`;
  return `${status === "written" ? "Wrote" : "Updated"} the knowledge index in ${file}: sessions here read a rules file only when the task needs it.`;
}

const TITLE = "Set up Botalot";

/** The one format a setup ticket has. */
const TICKET = `## Purpose
Set up Botalot in this repository.

## Acceptance criteria
- [ ] \`${CONTRACT_FILE}\` is on the default branch.
- [ ] The contract turns on the \`spec\` workflow.
- [ ] The contract says where the OpenSpec folder is (\`openspecLocation\`).
- [ ] The contract passes Botalot's check.
`;

/**
 * Commit one file on top of `base` and push it as `branch`. It is built in git's store with an index of its own, so
 * the checkout, its branch and any work in it are never touched, and the repo's commit hooks don't run on it.
 */
function pushFile(repo, { base, branch, path, text, message }) {
  const dir = mkdtempSync(join(tmpdir(), "botalot-setup-"));
  const env = { GIT_INDEX_FILE: join(dir, "index") };
  const plumb = (args, input) => must("git", args, { cwd: repo, env, input });
  try {
    const blob = plumb(["hash-object", "-w", "--stdin"], text);
    plumb(["read-tree", base]);
    plumb(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`]);
    const commit = plumb(["commit-tree", plumb(["write-tree"]), "-p", base, "-F", "-"], message);
    git(repo, "push", "--no-verify", "origin", `${commit}:refs/heads/${branch}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Origin's default branch, freshly fetched, as { name, ref }. */
function remoteDefault(repo) {
  const fetched = tryGit(repo, "fetch", "origin");
  if (fetched.code !== 0) throw new Error(`Could not fetch from origin, so nothing was set up: ${fetched.stderr.trim().split("\n")[0]}`);
  if (tryGit(repo, "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD").code !== 0) tryGit(repo, "remote", "set-head", "origin", "--auto");
  const name = defaultBranch(repo);
  const ref = `origin/${name}`;
  if (tryGit(repo, "rev-parse", "--verify", "--quiet", ref).code !== 0) throw new Error(`origin has no ${name} branch to add the contract to. Push one first.`);
  return { name, ref };
}

/** The setup ticket, its branch and its pull request, each made only when it isn't there yet. Returns what to print. */
function proposeContract(repo, { name, ref }) {
  let ticket = listTickets(repo).find((t) => t.title === TITLE);
  const lines = [];
  if (ticket) lines.push(`The ticket is already open: ${ticket.url}`);
  else {
    if (!typeNames(repo).includes("Task")) throw new Error("No ticket or pull request was made, because GitHub's Task issue type is missing or turned off for this repo. Turn it on, then run setup again.");
    ticket = createTicket(repo, { title: TITLE, body: TICKET, type: "Task", labels: [] });
    lines.push(`Ticket: ${ticket.url}`);
    if (ticket.type !== "Task") lines.push("GitHub did not set its Task type: that needs write access to the repo.");
  }

  const branch = `${ticket.number}-set-up-botalot`;
  const open = prForBranch(repo, branch);
  if (open) return [...lines, `The pull request is already open: ${open}`];
  if (tryGit(repo, "ls-remote", "--exit-code", "--heads", "origin", branch).code !== 0) {
    pushFile(repo, { base: ref, branch, path: CONTRACT_FILE, text: FIRST_CONTRACT, message: "chore: set up Botalot" });
  }
  const dir = mkdtempSync(join(tmpdir(), "botalot-setup-"));
  try {
    const bodyFile = join(dir, "body.md");
    writeFileSync(bodyFile, `Adds \`${CONTRACT_FILE}\`, which turns on Botalot's spec workflow here.\n\nCloses #${ticket.number}\n`);
    lines.push(`Pull request: ${openPr(repo, { title: "chore: set up Botalot", bodyFile, base: name, head: branch })}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return lines;
}

/**
 * Set a repo up: create the Spec and Design issue types GitHub doesn't have, and, when the default branch has no
 * contract, open a ticket and a pull request that adds one. Running it again makes nothing twice, and the local
 * checkout is never changed. Returns the lines to print and whether all of it worked.
 */
export function setupRepo(cwd) {
  const repo = mainCheckout(cwd);
  const base = remoteDefault(repo);
  const lines = [];
  let ok = true;

  try {
    const { set } = syncTypes(repo, { fix: true });
    lines.push(set.length ? `Issue types created on GitHub: ${set.join(", ")}.` : "The Spec and Design issue types are already on GitHub.");
  } catch (err) {
    ok = false;
    lines.push(`The Spec and Design issue types are not on GitHub yet, so a spec can't be filed. ${err.message}`, "Then run setup again.");
  }

  const committed = tryGit(repo, "show", `${base.ref}:${CONTRACT_FILE}`);
  if (committed.code === 0) {
    lines.push(`${CONTRACT_FILE} is already on ${base.name}; left as it is.`);
    const { contract, problems } = checkContractText(committed.stdout);
    if (problems.length) return { ok: false, lines: [...lines, "It does not pass yet:", ...problems.map((p) => `- ${p}`)] };
    if (!contract.workflows.includes("spec")) lines.push(`To write specs here, add "spec" to its "workflows", and "openspecLocation": "${DEFAULT_OPENSPEC}".`);
    else if (ok) lines.push("This repo is set up. A spec can start.");
    return { ok, lines };
  }

  try {
    lines.push(...proposeContract(repo, base), "Next: merge the pull request. A spec can start once it is merged.");
  } catch (err) {
    return { ok: false, lines: [...lines, err.message] };
  }
  const local = join(repo, CONTRACT_FILE);
  if (existsSync(local)) {
    const same = readFileSync(local, "utf8").replace(/\r\n/g, "\n") === FIRST_CONTRACT;
    lines.push(`This folder has its own ${CONTRACT_FILE} that isn't on ${base.name}${same ? "" : ", and it differs from the one in the pull request"}. Delete it before you pull, or git will refuse to.`);
  }
  return { ok, lines };
}
