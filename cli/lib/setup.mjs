// Setting a repo up: a pull request with a contract that turns on the spec workflow, and the issue types its
// tickets use. Nothing is guessed, and every other workflow is turned on by hand once the repo says what that workflow needs.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONTRACT_FILE, DEFAULT_OPENSPEC, checkContractText } from "./contract.mjs";
import { must } from "./exec.mjs";
import { defaultBranch, git, hasFolder, mainCheckout, tryGit } from "./git.mjs";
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
const PR_TITLE = "chore: set up Botalot";

/** The one format a setup ticket has. */
const TICKET = `## Purpose
Set up Botalot in this repository.

## Acceptance criteria
- [ ] \`${CONTRACT_FILE}\` is on the default branch
- [ ] The contract turns on the \`spec\` workflow
- [ ] The contract says where the OpenSpec folder is (\`openspecLocation\`)
- [ ] \`botalot check\` passes
`;

/**
 * The files of `base` with `files` ([path, text] pairs) added, as a git tree. It is built in git's store with an index
 * of its own, so the checkout, its branch and any work in it are never touched.
 */
function buildTree(repo, base, files) {
  const dir = mkdtempSync(join(tmpdir(), "botalot-setup-"));
  const env = { GIT_INDEX_FILE: join(dir, "index") };
  const plumb = (args, input) => must("git", args, { cwd: repo, env, input });
  try {
    plumb(["read-tree", base]);
    for (const [path, text] of files) plumb(["update-index", "--add", "--cacheinfo", `100644,${plumb(["hash-object", "-w", "--stdin"], text)},${path}`]);
    return plumb(["write-tree"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The files setup proposes: the contract, and an empty OpenSpec folder when there is none. */
function buildSetup(repo, base) {
  const addsFolder = !hasFolder(repo, base.ref, DEFAULT_OPENSPEC);
  // Git keeps no empty folders, so each needs a file.
  const folder = addsFolder ? ["changes", "specs"].map((name) => [`${DEFAULT_OPENSPEC}/${name}/.gitkeep`, ""]) : [];
  return { tree: buildTree(repo, base.ref, [[CONTRACT_FILE, FIRST_CONTRACT], ...folder]), addsFolder };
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
function proposeContract(repo, { name, ref }, { tree, addsFolder }) {
  let ticket = listTickets(repo).find((t) => t.title === TITLE);
  const lines = [];
  if (ticket) lines.push(`The ticket is already open: ${ticket.url}`);
  else {
    if (!typeNames(repo).includes("Task")) throw new Error("No ticket or pull request was made, because GitHub's Task issue type is missing or turned off for this repo. Turn it on, then run setup again.");
    ticket = createTicket(repo, { title: TITLE, body: TICKET, type: "Task", labels: [] });
    lines.push(`Ticket: ${ticket.url}`);
    if (ticket.type !== "Task") lines.push("GitHub did not set its Task type: that needs write access to the repo.");
  }

  const closes = `Closes: #${ticket.number}`;
  const branch = `${ticket.number}-set-up-botalot`;
  const open = prForBranch(repo, branch);
  if (open) return [...lines, `The pull request is already open: ${open}`];
  if (tryGit(repo, "ls-remote", "--exit-code", "--heads", "origin", branch).code !== 0) {
    // The repo's own commit hooks don't run on this commit.
    const commit = must("git", ["commit-tree", tree, "-p", ref, "-F", "-"], { cwd: repo, input: `${PR_TITLE}\n\n${closes}\n` });
    git(repo, "push", "--no-verify", "origin", `${commit}:refs/heads/${branch}`);
  }
  const dir = mkdtempSync(join(tmpdir(), "botalot-setup-"));
  try {
    const bodyFile = join(dir, "body.md");
    writeFileSync(bodyFile, `Adds \`${CONTRACT_FILE}\`, which turns on Botalot's spec workflow here${addsFolder ? `, and an empty \`${DEFAULT_OPENSPEC}\` folder for the specs` : ""}. \`botalot check\` passes on it.\n\n${closes}\n`);
    lines.push(`Pull request: ${openPr(repo, { title: PR_TITLE, bodyFile, base: name, head: branch })}`);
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

  const check = (text, ref) => checkContractText(text, (folder) => hasFolder(repo, ref, folder));
  const committed = tryGit(repo, "show", `${base.ref}:${CONTRACT_FILE}`);
  if (committed.code === 0) {
    lines.push(`${CONTRACT_FILE} is already on ${base.name}; left as it is.`);
    const { contract, problems } = check(committed.stdout, base.ref);
    if (problems.length) return { ok: false, lines: [...lines, "It does not pass yet:", ...problems.map((p) => `- ${p}`)] };
    if (!contract.workflows.includes("spec")) lines.push(`To write specs here, add "spec" to its "workflows", and "openspecLocation": "${DEFAULT_OPENSPEC}".`);
    else if (ok) lines.push("This repo is set up. A spec can start.");
    return { ok, lines };
  }

  try {
    // Checked on the files themselves, before anything is made on GitHub.
    const setup = buildSetup(repo, base);
    const { problems } = check(FIRST_CONTRACT, setup.tree);
    if (problems.length) return { ok: false, lines: [...lines, "No ticket or pull request was made, because the contract would not pass its check:", ...problems.map((p) => `- ${p}`)] };
    lines.push("The contract passes its check.");
    lines.push(...proposeContract(repo, base, setup), "Next: merge the pull request. A spec can start once it is merged.");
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
