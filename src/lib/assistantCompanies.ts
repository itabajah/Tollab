/**
 * Who gets what a student sends to the assistant. The privacy screen names them,
 * so this has to change together with the agent's model or its host.
 */
export const AGENT_HOST = { name: 'Kotama', privacy: 'https://platform.kotama.ai/privacy' }
export const MODEL_COMPANY = {
  name: 'DeepSeek',
  privacy: 'https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html',
}

/**
 * What a student agreed to. Another company changes it by itself; raise the number
 * when more is sent than before. Either way everyone is asked again.
 */
export const CONSENT = `${AGENT_HOST.name}+${MODEL_COMPANY.name}/1`
