/**
 * OpenAI-compatible BYOK LLM router client supporting multi-turn function
 * calling (tools + tool_calls). Attaches visitor keys strictly to the router
 * Authorization header and never forwards keys to peers, URLs, or prompts.
 */
export class LlmRouterClient {
  constructor(fetchImpl) {
    this._fetch = fetchImpl
  }

  /**
   * Perform a single OpenAI-compatible chat completion turn with tools.
   */
  async createChatCompletion({ baseUrl, apiKey, model, messages, tools }) {
    const cleanKey = String(apiKey ?? '').trim()
    if (!cleanKey) {
      throw new Error('BYOK API key is required for live router inference.')
    }

    const endpoint = `${String(baseUrl).replace(/\/$/, '')}/chat/completions`
    const payload = {
      model: model || 'gpt-4o-mini',
      temperature: 0.2,
      messages
    }
    if (Array.isArray(tools) && tools.length > 0) {
      payload.tools = tools
      payload.tool_choice = 'auto'
    }

    const response = await this._fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`
      },
      body: JSON.stringify(payload)
    })

    if (!response.ok) {
      throw new Error(`LLM router returned HTTP ${response.status}`)
    }

    const data = await response.json()
    const choice = data?.choices?.[0]
    if (!choice?.message) {
      throw new Error('LLM router returned an empty completion choice.')
    }
    return choice.message
  }
}
