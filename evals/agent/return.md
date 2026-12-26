Answer with one JSON object and nothing else, no code fence:
{"reply": text, "changes": [changes, or empty], "choices": [up to three short texts the student could send as their next message, or empty], "lookup": [courses to look up in the catalog, or empty]}
Write `reply` first. Use `choices` only when you asked the student something in a message, never for a file.