# The assistant's agent, saved outside Kotama

Everything that makes up the agent, so that it can run somewhere else if Kotama is no
longer an option. Saved on 26 December 2026, with the instructions for looking up courses,
moving classes and marking recordings.

| File             | What it is                                                    |
| ---------------- | ------------------------------------------------------------- |
| `instruction.md` | What the agent is told                                        |
| `return.md`      | The form its answer must have                                 |
| `agent.json`     | The model and its settings. The key is not here            |

The rest is in the app, not in Kotama: what is sent about a semester and how the answer
is checked (`src/domain/assistant.ts`), and the chat itself, which stays in the student's
browser. The agent has no tools, no memory and no files of its own.

After a change to the published agent, change these files too, and then run
`pnpm vitest run workers -u`, which writes them into the worker.

## What the model receives

Every message is on its own. Nothing depends on an earlier one.

1. A system message:

   ```
   ### SYSTEM PROMPT


   ### SYSTEM INSTRUCTION
   <instruction.md>

   ### OUTPUT FORMAT
   <return.md>
   ```

   To put it together exactly as Kotama does, and compare it with `system_prompt_sha256`
   in `agent.json`:

   ```bash
   { printf '### SYSTEM PROMPT\n\n\n### SYSTEM INSTRUCTION\n'; cat instruction.md
     printf '\n\n### OUTPUT FORMAT\n'; cat return.md; } | sha256sum
   ```

2. A user message: the student's words, an empty line, and then

   ```
   SEMESTER
   {"now":"2026-12-24 Thursday 03:20","language":"en","days":[],"courses":[],"exams":[]}
   CHAT
   (none)
   ```

   The student's words are `FILE` for a file without a message, and `DAILY_CHECK` for
   the daily check. Pages of a file go along as JPEG pictures.

It answers with JSON:

```json
{ "reply": "Hi! I don't see any courses in Tollab yet.", "changes": [], "choices": [] }
```

## Moving it to another service

Any service will do that has a model that reads pictures, answers in JSON, and takes
requests in the common "chat completions" form. The same model, DeepSeek V4.1 Flash,
is offered by several.

The switch is prepared. The steps are in
[`workers/assistant/README.md`](../../workers/assistant/README.md), under "Move away from
Kotama". It takes a key at the new service, a few settings of the worker, and the new
names on the privacy screen. A plain model has no instructions of its own, so the worker
sends the system message above with every question.

Sign-in, the daily limits, the chat, the cards and the checks don't change.

Then run the 90 requests in `evals/` against the new service before students use it.
`evals/assistant.eval.ts` says how. They take a few cents. On Kotama 177 of 180 answers
were right, and the other three only mixed languages. Another model can need other instructions, even one that is better.
