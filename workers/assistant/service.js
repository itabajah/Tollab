import { SYSTEM_PROMPT } from './prompt.js'

/**
 * The question for an AI service other than Kotama, in the "chat completions" form
 * that most of them take. Kotama keeps the agent's instructions itself; a plain model
 * has none, so they go along with every question.
 *
 * `SERVICE_REQUEST` is JSON with the model and whatever only that service knows. The
 * rest is as the agent has it on Kotama (`evals/agent/agent.json`).
 */
export function serviceRequest(env, { prompt, context, images }) {
  const text = `${prompt}\n\n${context}`
  const pictures = images.map((data) => ({
    type: 'image_url',
    image_url: { url: `data:image/jpeg;base64,${data}` },
  }))
  return {
    url: env.SERVICE_URL,
    headers: { Authorization: `Bearer ${env.SERVICE_KEY}` },
    body: {
      max_tokens: 16_000,
      ...JSON.parse(env.SERVICE_REQUEST),
      response_format: { type: 'json_object' },
      stream: true,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: pictures.length > 0 ? [{ type: 'text', text }, ...pictures] : text,
        },
      ],
    },
  }
}
