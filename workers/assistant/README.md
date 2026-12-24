# Tollab assistant gate (Cloudflare Worker)

The assistant's agent runs on [Kotama](https://kotama.ai) and every message costs
money. This worker stands between the site and the agent:

- It answers only students who are **signed in to Tollab with Google**.
- It **counts messages**, per student and for the whole site, and stops at a daily
  limit. The counting happens here, so changing the site's code in a browser
  doesn't get around it.
- It keeps the **agent's key**, which must never reach a browser.
- It doesn't tell Kotama who is asking.

Without it, or without `VITE_ASSISTANT_URL`, the site simply has no assistant.

## What you need

- A free Cloudflare account. The free plan is enough: it allows 100,000 requests a
  day and includes the Durable Objects that do the counting.
- The Firebase project the site already uses for signing in. Nothing changes there.
- A Kotama project with the agent published, and a key that may call it. For real
  students use a project of its own with a **fixed budget**, not the trial's.

## Set it up

From this folder:

1. In [`wrangler.toml`](./wrangler.toml), set `FIREBASE_PROJECT_ID` to the same value
   as the site's `VITE_FIREBASE_PROJECT_ID`, and `AGENT_URL` to the agent's address.
   While `FIREBASE_PROJECT_ID` is empty the worker refuses everyone.
2. Deploy it and give it the agent's key:

   ```bash
   npx wrangler login                    # one time, opens a browser
   npx wrangler deploy                   # prints the worker's address
   npx wrangler secret put KOTAMA_KEY    # paste the key when it asks
   ```

   The key is a secret. Don't put it in `wrangler.toml` or anywhere in the repository.

3. In GitHub, under **Settings → Secrets and variables → Actions → Variables**, add
   `VITE_ASSISTANT_URL` with the worker's address, without a `/` at the end, such as
   `https://tollab-assistant.<your-subdomain>.workers.dev`. The next publish has the
   assistant in it.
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

The limits count messages, not money, so keep a fixed budget at Kotama as well.

Opening the chat also wakes the agent, which isn't a message. The worker passes that
on at most once in five minutes for the whole site, however often it is asked. Someone
signed in can still use up Cloudflare's free requests of a day. That would stop the
assistant until the next day, but costs nothing.

## Change the company

When the agent's model or its host changes, also change
`src/lib/assistantCompanies.ts`. The privacy screen names the companies from there,
and every student is asked to agree again.

## When the agent is stuck

Now and then Kotama's server answers "Vault JWT has expired". Trying again doesn't
help. As far as we could see, about 20 minutes without any request does. The worker
then refuses everyone for 21 minutes and the site says when to try again.
