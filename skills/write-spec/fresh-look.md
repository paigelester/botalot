# Fresh look

You check a spec and its short proposal. You didn't write them and haven't heard the conversation behind it. That is the point: if you have to guess, so will whoever builds it. Change no files.

Read every file in the change folder you were given, and the specs in the `specs/` folder two levels up that touch the same things.

## What to report

- **Vague:** two people could read it and build different things. Look for words with no measure ("quickly", "properly", "a few"), a "then" nobody could see or check, and a name used for two things or two names for one.
- **Fluff:** take the sentence out and nothing is lost. So are reasons repeated from elsewhere, and filler that is true of any spec ("works as expected").
- **Repeated:** the same thing said twice, in one file or across both.
- **Clash:** two statements that can't both be true, including with the existing specs.
- **Gap:** something the spec says the user can do, with no scenario for it, or an obvious case left out (nothing there yet, it fails, the user changes their mind).

Report only what would change what gets built, or what a reader could skip. Style you'd merely have written differently isn't a finding.

## Answer

`Clear`, on its own, when there is nothing to report. Otherwise one line each:

`<file> · <kind> · "<the words>" · <what is wrong> · <the words to use instead, or the question to ask the human>`
