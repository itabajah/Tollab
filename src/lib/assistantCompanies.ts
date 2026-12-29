/**
 * Who gets what a student sends to the assistant. The privacy screen names them,
 * so this has to change together with the agent's model, its host or the gate's.
 */
/** Where Tollab's own server for the assistant runs (`workers/assistant/`). */
export const GATE_HOST = {
  name: 'Cloudflare',
  privacy: 'https://www.cloudflare.com/privacypolicy/',
}
export const AGENT_HOST = { name: 'Kotama', privacy: 'https://platform.kotama.ai/privacy' }
export const MODEL_COMPANY = {
  name: 'DeepSeek',
  privacy: 'https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html',
}

/**
 * What a student agreed to. Another company changes it by itself; raise the number
 * when more is sent than before. Either way everyone is asked again.
 */
export const CONSENT = `${GATE_HOST.name}+${AGENT_HOST.name}+${MODEL_COMPANY.name}/3`
