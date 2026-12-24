# The assistant's agent, saved outside Kotama

Everything that makes up the agent, so that it can run somewhere else if Kotama is no
longer an option. Saved on 24 December 2026 and compared with the published agent.

| File             | What it is                                                    |
| ---------------- | ------------------------------------------------------------- |
| `instruction.md` | What the agent is told                                        |
| `return.md`      | The form its answer must have                                 |
| `agent.json`     | The model and its settings. The key is not here            |

The rest is in the app, not in Kotama: what is sent about a semester and how the answer
is checked (`src/domain/assistant.ts`), and the chat itself, which stays in the student's
browser. The agent has no tools, no memory and no files of its own.

After a change to the published agent, change these files too.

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

What is tied to Kotama today:

- `workers/assistant/worker.js`: the form of the request (`readQuestion`), the headers
  with the key (`agentHeaders`), waking the agent, and the pause when it is stuck. The
  last two are only needed on Kotama. A plain model has no instructions of its own, so
  the gate has to send the system message above with every question.
- `src/services/assistant/client.ts`: how the answer is read while it is being written
  (`ask`), and the form of the request on a copy without the gate (`kotamaQuestion`).
- `workers/assistant/wrangler.toml`: the address and the name of the key.
- `src/lib/assistantCompanies.ts`: the companies named on the privacy screen. Changing
  them asks every student to agree again.

Sign-in, the daily limits, the chat, the cards and the checks don't change.

Then run the 65 requests in `evals/` against the new service before students use it.
`evals/assistant.eval.ts` says how. They take a few cents. On Kotama 128 of 130 answers
were right. Another model can need other instructions, even one that is better.
