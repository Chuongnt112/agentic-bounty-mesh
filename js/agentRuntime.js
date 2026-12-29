/**
 * Portable client-side multi-agent runtime executing Neuro SAN network graphs
 * in both BYOK multi-turn tool-calling mode (Stage 1 conformant) and zero-key
 * deterministic workbench mode.
 */
export class AgentGraphRuntime {
  constructor(networkSpec, actionRegistry, privacyFirewall, peerBroker, llmRouter, localManifest) {
    this._network = networkSpec
    this._actions = actionRegistry
    this._privacy = privacyFirewall
    this._peerBroker = peerBroker
    this._router = llmRouter
    this._localManifest = localManifest
    this._maxSteps = Number(networkSpec?.max_steps ?? 10)
    this._agentsByName = this._indexAgents(networkSpec)
    this._frontMan = this._resolveFrontMan(networkSpec)
    this._partnerUrl = 'https://jdz-green.github.io/bounty-desk/bounty_desk'
  }

  /**
   * Execute a visitor prompt using BYOK LLM router when apiKey is present,
   * or deterministic local execution when running keyless.
   */
  async run(userPrompt, byokConfig = {}) {
    const trace = []
    let stepsUsed = 0
    let toolCallsUsed = 0

    const recordStep = (agent, action, detail) => {
      stepsUsed += 1
      if (stepsUsed > this._maxSteps * 2) {
        throw new Error(`Runtime exceeded step budget (${this._maxSteps})`)
      }
      trace.push({
        step: stepsUsed,
        agent,
        action,
        detail,
        timestamp: new Date().toISOString()
      })
    }

    const scrubResult = this._privacy.scrub(userPrompt)
    const safePrompt = scrubResult.sanitizedText
    recordStep('privacy_guard', 'scrub_sensitive_text', {
      redacted: scrubResult.redacted,
      findings: scrubResult.findings
    })

    const hasApiKey = Boolean(String(byokConfig.apiKey ?? '').trim())
    if (hasApiKey) {
      return this._runByokLoop(
        safePrompt,
        scrubResult.findings,
        byokConfig,
        recordStep,
        () => {
          toolCallsUsed += 1
          return toolCallsUsed
        },
        () => ({ stepsUsed, toolCallsUsed, trace })
      )
    }

    return this._runDeterministicMode(
      safePrompt,
      scrubResult.findings,
      recordStep,
      () => {
        toolCallsUsed += 1
        return toolCallsUsed
      },
      () => ({ stepsUsed, toolCallsUsed, trace })
    )
  }

  async _runByokLoop(safePrompt, privacyFindings, byokConfig, recordStep, bumpToolCall, snapshotStats) {
    const messages = [
      { role: 'system', content: this._frontMan.instructions },
      { role: 'user', content: safePrompt }
    ]
    const openAiTools = this._buildModelTools()
    let lastStructured = {}

    for (let turn = 0; turn < this._maxSteps; turn += 1) {
      recordStep(this._frontMan.name, 'llm_router_request', {
        turn: turn + 1,
        model: byokConfig.model || this._network.llm_config?.model_name || 'gpt-4o-mini'
      })

      const assistantMsg = await this._router.createChatCompletion({
        baseUrl: byokConfig.baseUrl || this._localManifest.llm_router.base_url,
        apiKey: byokConfig.apiKey,
        model: byokConfig.model || this._network.llm_config?.model_name || 'gpt-4o-mini',
        messages,
        tools: openAiTools
      })

      messages.push(assistantMsg)
      const calls = Array.isArray(assistantMsg.tool_calls) ? assistantMsg.tool_calls : []

      if (calls.length === 0) {
        const stats = snapshotStats()
        return {
          intent: 'BYOK_AGENT_LOOP',
          sanitizedPrompt: safePrompt,
          privacyFindings,
          structuredResult: lastStructured,
          answer: String(assistantMsg.content ?? ''),
          routerMode: 'BYOK_LIVE',
          stepsUsed: stats.stepsUsed,
          toolCallsUsed: stats.toolCallsUsed,
          trace: stats.trace
        }
      }

      for (const call of calls) {
        bumpToolCall()
        const toolName = call.function?.name || ''
        const parsedArgs = this._safeParseJson(call.function?.arguments)
        const toolOutput = await this._dispatchModelToolCall(toolName, parsedArgs)
        lastStructured = toolOutput
        recordStep(this._frontMan.name, `tool:${toolName}`, toolOutput)
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(toolOutput)
        })
      }
    }

    const stats = snapshotStats()
    return {
      intent: 'BYOK_AGENT_LOOP',
      sanitizedPrompt: safePrompt,
      privacyFindings,
      structuredResult: lastStructured,
      answer: 'Reached configured max_steps execution limit safely.',
      routerMode: 'BYOK_LIVE',
      stepsUsed: stats.stepsUsed,
      toolCallsUsed: stats.toolCallsUsed,
      trace: stats.trace
    }
  }

  async _dispatchModelToolCall(toolName, args) {
    if (toolName === 'partner_bounty_desk' || toolName === 'bounty_desk') {
      const requestText = String(args?.request ?? 'List machine-payable developer bounties.')
      try {
        return await this._peerBroker.fetchPeerManifest(this._partnerUrl, requestText)
      } catch (error) {
        return { ok: false, status: 'error', reason: error.message }
      }
    }

    if (toolName === 'roi_evaluator') {
      return this._actions.invoke('evaluate_bounty_roi', this._extractBountyArgs(String(args?.request ?? '')))
    }
    if (toolName === 'scam_guard') {
      return this._actions.invoke('screen_scam_risk', this._extractScamArgs(String(args?.request ?? '')))
    }
    if (toolName === 'spec_auditor') {
      return this._actions.invoke('audit_agent_manifest', {})
    }

    try {
      return await this._actions.invoke(toolName, args)
    } catch (error) {
      return { ok: false, status: 'error', reason: error.message }
    }
  }

  async _runDeterministicMode(safePrompt, privacyFindings, recordStep, bumpToolCall, snapshotStats) {
    const lower = safePrompt.toLowerCase()
    let structuredResult = {}
    let answer = ''
    let intent = 'EVALUATE_BOUNTY'

    if (lower.includes('partner') || lower.includes('bounty desk') || /https?:\/\/[^\s]+/i.test(safePrompt)) {
      intent = 'PEER_LOOKUP'
      const urlMatch = safePrompt.match(/https?:\/\/[^\s]+/i)
      const targetUrl = urlMatch ? urlMatch[0] : this._partnerUrl
      bumpToolCall()
      try {
        structuredResult = await this._peerBroker.fetchPeerManifest(targetUrl, safePrompt)
        answer = structuredResult.ok
          ? `Fetched peer manifest from ${structuredResult.origin} (brand: ${structuredResult.manifest?.brand || 'unknown'}).`
          : `Peer request stopped: ${structuredResult.reason || structuredResult.status}.`
      } catch (error) {
        structuredResult = { ok: false, error: error.message }
        answer = `Peer policy blocked request: ${error.message}`
      }
      recordStep('bounty_coordinator', 'peer_lookup', structuredResult)
    } else if (lower.includes('seal') || lower.includes('dossier')) {
      intent = 'SEAL_DOSSIER'
      bumpToolCall()
      structuredResult = await this._actions.invoke('seal_submission_dossier', {
        opportunity_id: (safePrompt.match(/OPP-\d+/i) || ['OPP-011'])[0].toUpperCase(),
        title: safePrompt.slice(0, 72),
        expected_reward_usd: this._extractNumber(safePrompt, /\$\s?(\d+(?:\.\d+)?)/, 2000),
        target_region: 'VN'
      })
      answer = structuredResult.sealed
        ? `Sealed submission dossier with Web Crypto SHA-256: ${structuredResult.dossierHash}`
        : `Sealing cancelled: ${structuredResult.reason}`
      recordStep('bounty_coordinator', 'tool:website_seal_submission_dossier', structuredResult)
    } else if (lower.includes('scam') || lower.includes('screen') || lower.includes('0% hire')) {
      intent = 'SCREEN_SCAM'
      bumpToolCall()
      structuredResult = await this._actions.invoke('screen_scam_risk', this._extractScamArgs(safePrompt))
      answer = `Scam Risk Verdict: ${structuredResult.verdict} (${structuredResult.flagCount} flags). ${structuredResult.recommendation}`
      recordStep('scam_guard', 'tool:website_screen_scam_risk', structuredResult)
    } else if (lower.includes('scaffold') || lower.includes('generate manifest')) {
      intent = 'SCAFFOLD_MANIFEST'
      const brandMatch = safePrompt.match(/for\s+(?:an?\s+)?([A-Za-z0-9\s-]{3,40})/i)
      bumpToolCall()
      structuredResult = await this._actions.invoke('scaffold_agent_manifest', {
        brand: brandMatch ? brandMatch[1].trim() : 'Open Agentic Site'
      })
      answer = `Generated MVP 0.3 manifest for '${structuredResult.manifest.brand}' (score: ${structuredResult.audit.score}%).`
      recordStep('spec_auditor', 'tool:website_scaffold_agent_manifest', structuredResult)
    } else if (lower.includes('audit') || lower.includes('conformance')) {
      intent = 'AUDIT_MANIFEST'
      bumpToolCall()
      structuredResult = await this._actions.invoke('audit_agent_manifest', {})
      answer = `Local manifest '${this._localManifest.brand}' conformance: ${structuredResult.score}% (${structuredResult.passedCount}/${structuredResult.totalChecks} checks passed).`
      recordStep('spec_auditor', 'tool:website_audit_agent_manifest', structuredResult)
    } else {
      intent = 'EVALUATE_BOUNTY'
      bumpToolCall()
      structuredResult = await this._actions.invoke('evaluate_bounty_roi', this._extractBountyArgs(safePrompt))
      answer = `Net ROI Verdict: ${structuredResult.verdict} | Net: $${structuredResult.netTakeHomeUsd} ($${structuredResult.hourlyNetUsd}/hr after ${structuredResult.estimatedFeePct}% est. fees) | Score: ${structuredResult.score}/100.`
      recordStep('roi_evaluator', 'tool:website_evaluate_bounty_roi', structuredResult)
    }

    const stats = snapshotStats()
    return {
      intent,
      sanitizedPrompt: safePrompt,
      privacyFindings,
      structuredResult,
      answer,
      routerMode: 'LOCAL_DETERMINISTIC',
      stepsUsed: stats.stepsUsed,
      toolCallsUsed: stats.toolCallsUsed,
      trace: stats.trace
    }
  }

  _buildModelTools() {
    const actionTools = this._actions.toOpenAiTools()
    const partnerTool = {
      type: 'function',
      function: {
        name: 'partner_bounty_desk',
        description: 'Contact linked partner site Bounty Desk (https://jdz-green.github.io/bounty-desk/bounty_desk) after explicit visitor consent.',
        parameters: {
          type: 'object',
          required: ['request'],
          properties: {
            request: { type: 'string', description: 'Short request under 140 characters with no private details.' }
          }
        }
      }
    }
    return [...actionTools, partnerTool]
  }

  _indexAgents(networkSpec) {
    const map = new Map()
    for (const item of networkSpec?.tools ?? []) {
      if (typeof item?.instructions === 'string') {
        map.set(item.name, item)
      }
    }
    return map
  }

  _resolveFrontMan(networkSpec) {
    const declared = this._localManifest?.networks?.[0]?.front_man
    if (declared && this._agentsByName.has(declared)) {
      return this._agentsByName.get(declared)
    }
    return Array.from(this._agentsByName.values())[0]
  }

  _extractBountyArgs(prompt) {
    return {
      title: prompt.slice(0, 72),
      reward_usd: this._extractNumber(prompt, /\$\s?(\d+(?:\.\d+)?)/, 250),
      estimated_hours: this._extractNumber(prompt, /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i, 6),
      capital_usd: this._extractNumber(prompt, /capital[:\s]*\$?\s?(\d+(?:\.\d+)?)/i, 0),
      region_supported: !/not\s+supported|excluded|restricted/i.test(prompt),
      payment_method: (prompt.match(/\b(USDC|USDT|Wise|PayPal|Stripe|Upwork|ETH|Payoneer)\b/i) || ['USDC'])[0]
    }
  }

  _extractScamArgs(prompt) {
    return {
      offered_hourly_usd: this._extractNumber(prompt, /\$\s?(\d+(?:\.\d+)?)\s*\/\s*hr/i, 100),
      client_spent_usd: this._extractNumber(prompt, /\$\s?(\d+(?:\.\d+)?)\s*spent/i, 0),
      hire_rate_pct: this._extractNumber(prompt, /(\d+(?:\.\d+)?)\s*%\s*hire/i, 0),
      account_age_days: this._extractNumber(prompt, /(\d+)\s*days?\s*ago/i, 5),
      asks_to_run_unverified_repo: /run\s+(?:a\s+)?repo|binary|test\s+repo/i.test(prompt),
      asks_upfront_deposit: /deposit|unlock\s+fee|pay\s+to\s+start/i.test(prompt)
    }
  }

  _extractNumber(text, regex, fallback) {
    const match = text.match(regex)
    return match ? Number(match[1]) : fallback
  }

  _safeParseJson(raw) {
    if (typeof raw === 'object' && raw !== null) {
      return raw
    }
    try {
      return JSON.parse(String(raw || '{}'))
    } catch {
      return {}
    }
  }
}
