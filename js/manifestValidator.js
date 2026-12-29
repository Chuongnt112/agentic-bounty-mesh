/**
 * Validates agent-manifest.json and Neuro SAN network.json payloads against
 * the Worldwide Agentic Web MVP Profile 0.3 normative checklist.
 */
export class ManifestValidator {
  /**
   * Run all conformance checks against a manifest object.
   */
  auditManifest(manifest) {
    const checks = [
      this._checkBrand(manifest),
      this._checkSpecProfile(manifest),
      this._checkNetworksArray(manifest),
      this._checkFrontManPointers(manifest),
      this._checkLlmRouter(manifest),
      this._checkPeerPolicy(manifest),
      this._checkAgentMcp(manifest)
    ]

    const passed = checks.filter((item) => item.passed).length
    const score = Math.round((passed / checks.length) * 100)

    return {
      conformant: passed === checks.length,
      score,
      passedCount: passed,
      totalChecks: checks.length,
      checks
    }
  }

  /**
   * Validate a Neuro SAN network definition containing a tools array.
   */
  auditNetwork(network, expectedFrontMan = null) {
    const entries = Array.isArray(network?.tools) ? network.tools : []
    const agents = entries.filter((item) => typeof item?.instructions === 'string')
    const agentNames = new Set(agents.map((item) => item.name))
    const frontManName = expectedFrontMan || agents[0]?.name || ''
    const frontManPresent = Boolean(frontManName && agentNames.has(frontManName))
    const hasLimits = Number(network?.max_steps ?? 0) > 0
    const privateContextValid = this._validatePrivateContextRules(agents)

    return {
      valid: frontManPresent && hasLimits && privateContextValid && agents.length > 0,
      frontManPresent,
      hasLimits,
      privateContextValid,
      agentCount: agents.length,
      toolStubCount: entries.length - agents.length
    }
  }

  _validatePrivateContextRules(agents) {
    for (const agent of agents) {
      const allow = agent?.allow
      if (!allow) {
        continue
      }
      const scopes = [allow.to_downstream, allow.from_downstream, allow.to_upstream]
      for (const scope of scopes) {
        const rule = scope?.sly_data
        if (rule === undefined || rule === false) {
          continue
        }
        if (rule === true) {
          return false
        }
        if (Array.isArray(rule) && rule.includes('*')) {
          return false
        }
      }
    }
    return true
  }

  _checkBrand(manifest) {
    const valid = typeof manifest?.brand === 'string' && manifest.brand.trim().length > 0
    return this._buildCheck('brand', valid, 'Non-empty brand identifier required')
  }

  _checkSpecProfile(manifest) {
    const profile = String(manifest?.spec_profile ?? '')
    const valid = profile.startsWith('worldwide-agentic-web-mvp-')
    return this._buildCheck('spec_profile', valid, 'Must declare worldwide-agentic-web-mvp-* profile')
  }

  _checkNetworksArray(manifest) {
    const valid = Array.isArray(manifest?.networks) && manifest.networks.length > 0
    return this._buildCheck('networks', valid, 'At least one published network entry required')
  }

  _checkFrontManPointers(manifest) {
    const networks = Array.isArray(manifest?.networks) ? manifest.networks : []
    const valid = networks.length > 0 && networks.every(
      (net) => Boolean(net?.name && net?.front_man && net?.hocon)
    )
    return this._buildCheck(
      'network_front_man',
      valid,
      'Each network must declare name, front_man, and hocon pointer'
    )
  }

  _checkLlmRouter(manifest) {
    const router = manifest?.llm_router
    const valid = Boolean(
      router &&
      typeof router.base_url === 'string' &&
      router.base_url.startsWith('https://')
    )
    return this._buildCheck('llm_router', valid, 'llm_router must expose an HTTPS base_url')
  }

  _checkPeerPolicy(manifest) {
    const policy = manifest?.peer_policy
    const allowedModes = ['closed', 'open', 'consent', 'allowlist', 'deny']
    const valid = Boolean(policy && allowedModes.includes(policy.mode))
    return this._buildCheck('peer_policy', valid, 'peer_policy.mode must be closed or open')
  }

  _checkAgentMcp(manifest) {
    const mcp = manifest?.agent_mcp
    const valid = Boolean(mcp && typeof mcp.protocol === 'string' && typeof mcp.available === 'boolean')
    return this._buildCheck('agent_mcp', valid, 'agent_mcp metadata must declare protocol and availability')
  }

  _buildCheck(id, passed, requirement) {
    return { id, passed, requirement }
  }
}
