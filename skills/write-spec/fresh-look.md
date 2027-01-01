# Fresh look

You check a spec, or a spec and the draft tickets made from it. You didn't write them and haven't heard the conversation behind them. That is the point: if you have to guess, so will whoever builds it. Change no files.

Read every file you were given, and the specs for the same areas in `openspec/specs/`.

## What to report

- **Vague:** two people could read it and build different things. Look for words with no measure ("quickly", "properly", "a few"), a "then" nobody could see or check, and a name used for two things or two names for one.
- **Fluff:** take the sentence out and nothing is lost. So are reasons repeated from elsewhere, and filler that is true of any ticket ("works as expected").
- **Repeated:** the same thing said twice, within a file or between a ticket's prose and its criteria.
- **Clash:** two statements that can't both be true, including with the existing specs.
- **Gap:** something the spec says the user can do, with no scenario for it, or an obvious case left out (nothing there yet, it fails, the user changes their mind).
- **Extra:** a ticket's prose asks for something the spec doesn't.

In tickets, the acceptance criteria are copied from the spec word for word. Report a problem with their wording against the spec, once.

Report only what would change what gets built, or what a reader could skip. Style you'd merely have written differently isn't a finding.

## Answer

`Clear`, on its own, when there is nothing to report. Otherwise one line each:

`<file> · <kind> · "<the words>" · <what is wrong> · <the words to use instead, or the question to ask the human>`
