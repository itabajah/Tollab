# Tollab assistant gate (Cloudflare Worker)

The assistant's agent runs on [Kotama](https://kotama.ai) and every message costs
money. This worker stands between the site and the agent:

- It answers only students who are **signed in to Tollab with Google**.
- It **counts messages**, per student and for the whole site, and stops at a daily
  limit. The counting happens here, so changing the site's code in a browser
  doesn't get around it.
- It can't open **what students saved**. It gets a pass that only proves who is asking,
  never the sign-in itself ([how that works](#how-it-knows-who-is-asking)).
- It keeps the **agent's key**, which must never reach a browser.
- It doesn't tell Kotama who is asking.

One is already running, at `https://tollab-assistant.tollab-app.workers.dev`, and
`.github/workflows/deploy.yml` builds the site with that address. It needs one thing from
the owner of the Firebase project:

## Before it answers: publish the database rules

1. Open the
   [rules of the database](https://console.firebase.google.com/project/unimanager-a0f7d/database/unimanager-a0f7d-default-rtdb/rules)
   in the Firebase console, replace the text with that of
   [`database.rules.json`](../../database.rules.json), and press **Publish**.

That is all. It can be done before or after the merge. Until then the assistant says that
it can't answer, and everything else works, saving and syncing too. The rules for what
students saved stay as they are: an account can read and write its own data and nobody
else's. New is a place for the assistant's passes, and one for problem reports.

## How it knows who is asking

The site used to have only the student's Firebase sign-in to show. That opens everything
the student saved, for up to an hour, so it must not go to any other server, whoever runs
it. Instead:

1. The student's browser makes a random secret and keeps it in memory. It writes only the
   secret's hash to `tollab/assistantPasses/<account>/<hash>` in the database, where the
   rules let nobody but that account write, and only when it signed in with Google.
2. It shows this worker the account's id and the secret.
3. The worker hashes the secret and looks whether that hash is there. The database shows
   an entry only to someone who already knows the hash, for 15 minutes, and never a list.

So the worker learns the account's id, but no name or email, and can't read or change
anything. What the database holds, and the address the worker asks for, are no use to
anyone who sees them. Turning the assistant off deletes the entry, and the pass stops
working at once.

What passes through the worker can't be hidden from whoever runs it: the messages, the
files and the semester without grades, notes and links. The privacy screen says so.

## The Kotama project behind it

The address in [`wrangler.toml`](./wrangler.toml) says "trial" because the assistant was
first tried out there. The same project is meant to serve students too, for now. What to
know about it:

- The agent there is the one the test requests in [`evals/`](../../evals/) were run on.
- It has **no budget of its own**. Only the daily message limits below hold back what is
  used.
- Kotama gives no promise that it is always up, and the project may end. The assistant
  then stops answering, and the rest of Tollab works as before.
  "[Move away from Kotama](#move-away-from-kotama)" says how to go on with another service.

## Switch the assistant off

1. In GitHub, under **Settings → Secrets and variables → Actions → Variables**, add
   `VITE_ASSISTANT_URL` with the value `off`.
2. Under **Actions → Deploy to GitHub Pages**, press **Run workflow**.

The site is then published without an assistant. Delete the variable and run it again to
bring it back. Everything else in Tollab works the same without it.

## What you need

- A free Cloudflare account. The free plan is enough: it allows 100,000 requests a
  day and includes the Durable Objects that do the counting.
- The Firebase project the site already uses, with the rules from above.
- A Kotama project with the agent published, and a key that may call it.

## Set up your own

From this folder:

1. In [`wrangler.toml`](./wrangler.toml), check that `FIREBASE_DATABASE_URL` is the
   site's `VITE_FIREBASE_DATABASE_URL`, without a `/` at the end, and set `AGENT_URL` to
   the agent's address. While `FIREBASE_DATABASE_URL` is empty the worker refuses everyone.
2. Deploy it and give it the agent's key:

   ```bash
   npx wrangler login                    # one time, opens a browser
   npx wrangler deploy                   # prints the worker's address
   npx wrangler secret put KOTAMA_KEY    # paste the key when it asks
   ```

   The key is a secret. Don't put it in `wrangler.toml` or anywhere in the repository.

3. In GitHub, under **Settings → Secrets and variables → Actions → Variables**, add
   `VITE_ASSISTANT_URL` with the worker's address, without a `/` at the end, such as
   `https://tollab-assistant.<your-subdomain>.workers.dev`. The next publish uses it
   instead of the one above.
4. Open the site, turn the assistant on and ask something. This is the first time a
   real Google sign-in meets the worker, so check it before telling anyone.

## Change the limits

In `wrangler.toml`, then run `npx wrangler deploy` again:

| Setting                | Now | Meaning                              |
| ---------------------- | --- | ------------------------------------ |
| `MESSAGES_PER_STUDENT` | 40  | Messages a day for one student       |
| `MESSAGES_PER_SITE`    | 600 | Messages a day for everyone together |

Days start at midnight in Israel. The daily check counts as a message, and so does
the second try the site makes by itself when an answer is unusable. A message the
agent never started on doesn't count. A missing or misspelled limit means that
nobody gets an answer, never that there is no limit.

The limits count messages, not money, so set a fixed budget at the service as well if it
has one.

Opening the chat also wakes the agent, which isn't a message. The worker passes that
on at most once in five minutes for the whole site, however often it is asked. Someone
signed in can still use up Cloudflare's free requests of a day. That would stop the
assistant until the next day, but costs nothing.

## Change the company

When the agent's model or its host changes, also change
`src/lib/assistantCompanies.ts`. The privacy screen names the companies from there,
and every student is asked to agree again.

## Move away from Kotama

The worker can ask another AI service instead: any that takes "chat completions"
requests, with a model that reads pictures and answers in JSON. While `SERVICE_URL` is
empty it asks Kotama. The agent itself is saved in [`evals/agent/`](../../evals/agent/README.md).

OpenRouter has the same model as the agent uses now, and its settings are filled in:

1. Make an account at the service, buy a little credit and make a key. Give the key a
   **spending limit**, if the service has one.
2. Try it with the 65 test requests, which take a few cents. From the repository:

   ```bash
   SERVICE_URL=https://openrouter.ai/api/v1/chat/completions SERVICE_KEY=… \
     pnpm vitest run --config evals/vitest.config.ts
   ```

3. Change the names in `src/lib/assistantCompanies.ts` and publish the site first, so
   that students are asked before their messages go to another company.
4. Set `SERVICE_URL` in `wrangler.toml`, then:

   ```bash
   npx wrangler secret put SERVICE_KEY
   npx wrangler deploy
   ```

The site itself needs no other change: it reads the answers of both. To go back, empty
`SERVICE_URL`, put the names back and deploy again. Sign-in and the daily limits stay
the same. Waking the agent and the pause when it is stuck are only for Kotama.

This was tested with a stand-in for such a service, not with a real one.

The instructions in `prompt.js` come from `evals/agent/`. After a change there, run
`pnpm vitest run workers -u` and deploy.

## When the agent is stuck

Now and then Kotama's server answers "Vault JWT has expired". Trying again doesn't
help. As far as we could see, about 20 minutes without any request does. The worker
then refuses everyone for 21 minutes and the site says when to try again.
