# Steps are check, run and recover; agents only judge

A workflow's steps were scripts and skills that wrote whatever they liked into the run's state, with their safety checks and clean-up mixed into the work. We decided that every step has three parts: a **check** that changes nothing and refuses when the step can't run safely; the **run**; and a **recover** that, when the run fails, reverses what it can, marks the failure (a failure label on the ticket, say) and reports it. A recover answers for its own step only. It never unwinds earlier steps, because a failure is answered by looping back (the workflow's `retryFrom`, formerly `onFail`) or by asking the human, not by undoing the run. The mark a recover leaves is cleared by the step's next successful run.

Steps are either **script steps** (deterministic: git, the issue tracker, the repo's checks) or **judge steps** (an agent, used only where a decision needs judgement). A judge step answers with structured output and acts on nothing; the script step after it does the acting. Building and fixing code are the one exception, since there the writing is the judgement. Skills that do deterministic work become script steps.

A step may **fan out** into copies that run at the same time, one per item of a list (one per review, say). Only steps that change no files may fan out, because the copies share one holding; the driver checks the tree is unchanged after them. Steps return their output, kept under their step id, instead of writing into the run's state, so that copies running at the same time cannot overwrite each other.

## Considered options

- **Unwind the whole run on failure**, as in a saga. Rejected: a failed verify should not un-claim the ticket or delete the branch; the run loops back to fix it instead.
- **Fan out builders, each in a holding of its own.** Rejected for now: it needs merging their work back together, and the cases that want parallel work today (reviews) only read.

## Consequences

- Steps that can't be reversed (a push, a comment) must be safe to run again: doing nothing the second time is what makes a retry safe.
- A recover that itself fails must not hide the first failure: the driver logs both and asks the human.
- A failed check gets no recover, since nothing changed; the driver's own report (`factory:needs-you` and a comment) is enough.
