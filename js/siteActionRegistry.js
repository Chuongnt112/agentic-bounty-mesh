/**
 * Registry of local site actions with schema validation and explicit
 * effect-based confirmation gates (read vs write vs irreversible).
 */
export class SiteActionRegistry {
  constructor(confirmIrreversibleProvider) {
    this._actions = new Map()
    this._confirmIrreversible = confirmIrreversibleProvider
  }

  /**
   * Register a site action definition with name, description, effect, schema, and execute.
   */
  register(definition) {
    this._actions.set(definition.name, definition)
  }

  /**
   * List all registered actions for UI inspection and model tool generation.
   */
  listActions() {
    return Array.from(this._actions.values()).map((action) => ({
      name: action.name,
      toolName: `website_${action.name}`,
      description: action.description,
      effect: action.effect || 'read',
      inputSchema: action.inputSchema
    }))
  }

  /**
   * Convert registered site actions into OpenAI function-calling tool definitions.
   */
  toOpenAiTools() {
    return this.listActions().map((action) => ({
      type: 'function',
      effect: action.effect,
      irreversible: action.effect === 'irreversible',
      function: {
        name: action.toolName,
        description: action.effect === 'irreversible'
          ? `${action.description} [effect: irreversible — requires visitor confirmation]`
          : `${action.description} [effect: ${action.effect}]`,
        parameters: action.inputSchema
      }
    }))
  }

  /**
   * Execute a site action by bare name or website_<name>, asking before irreversible actions.
   */
  async invoke(nameOrToolName, args) {
    const bareName = String(nameOrToolName).replace(/^website_/, '')
    const action = this._actions.get(bareName)
    if (!action) {
      throw new Error(`Unknown site action: ${nameOrToolName}`)
    }

    this._validateRequired(action, args)

    if (action.effect === 'irreversible') {
      const approved = await this._askConfirmation(action, args)
      if (!approved) {
        return {
          status: 'cancelled',
          ok: false,
          action: action.name,
          reason: 'Visitor declined irreversible action confirmation.'
        }
      }
    }

    const result = await action.execute(args ?? {})
    return {
      status: 'succeeded',
      ...result
    }
  }

  _validateRequired(action, args) {
    const required = action.inputSchema?.required ?? []
    for (const field of required) {
      if (args?.[field] === undefined || args?.[field] === null || args?.[field] === '') {
        throw new Error(`Missing required argument '${field}' for action '${action.name}'`)
      }
    }
  }

  async _askConfirmation(action, args) {
    if (typeof this._confirmIrreversible !== 'function') {
      return false
    }
    return Boolean(await this._confirmIrreversible({ action, args }))
  }
}

