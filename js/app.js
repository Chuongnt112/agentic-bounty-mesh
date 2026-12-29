import { registerActions } from '../site-actions.js'
import { AgentGraphRuntime } from './agentRuntime.js'
import { LlmRouterClient } from './llmRouterClient.js'
import { ManifestValidator } from './manifestValidator.js'
import { PeerConsentBroker } from './peerConsentBroker.js'
import { PrivacyFirewall } from './privacyFirewall.js'
import { SiteActionRegistry } from './siteActionRegistry.js'

/**
 * Browser UI controller wiring published MVP 0.3 artifacts, BYOK key storage,
 * irreversible action confirmations, and cross-origin peer consent modals.
 */
class WorkspaceUiController {
  constructor() {
    this._manifest = null
    this._network = null
    this._runtime = null
    this._actions = null
    this._validator = new ManifestValidator()
    this._lastStructuredJson = '{}'
    this._storageKey = 'agentic_bounty_mesh_byok_v1'
  }

  /**
   * Bootstrap manifest, Neuro SAN network graph, site actions, and DOM events.
   */
  async initialize() {
    this._manifest = await this._fetchJson('./agent-manifest.json')
    const networkPath = this._manifest.networks[0].hocon
    this._network = await this._fetchJson(networkPath)

    const privacy = new PrivacyFirewall()
    const peerBroker = new PeerConsentBroker(
      this._manifest,
      (request) => this._promptVisitorDialog({
        title: 'Cross-Origin Partner Consent Required',
        body: `Allow browser agent to contact ${request.origin} (${request.url})? Request preview: "${request.requestPreview || 'Manifest inspection'}"`,
        allowLabel: 'Approve Partner Call',
        denyLabel: 'Decline'
      }),
      window.fetch.bind(window)
    )

    this._actions = new SiteActionRegistry(
      ({ action, args }) => this._promptVisitorDialog({
        title: `Confirm Irreversible Action: ${action.name}`,
        body: `Approve executing irreversible site action "${action.name}" with arguments: ${JSON.stringify(args)}?`,
        allowLabel: 'Confirm Action',
        denyLabel: 'Cancel'
      })
    )
    registerActions(this._actions, this._manifest)

    this._runtime = new AgentGraphRuntime(
      this._network,
      this._actions,
      privacy,
      peerBroker,
      new LlmRouterClient(window.fetch.bind(window)),
      this._manifest
    )

    this._restoreSavedByokProfile()
    this._exposeBrowserAgentApi()
    this._renderInitialState()
    this._bindEvents()
  }

  async _fetchJson(path) {
    const response = await window.fetch(path)
    if (!response.ok) {
      throw new Error(`Failed to load ${path}: HTTP ${response.status}`)
    }
    return response.json()
  }

  _exposeBrowserAgentApi() {
    window.openAgenticWeb = {
      specProfile: this._manifest.spec_profile,
      manifest: this._manifest,
      network: this._network,
      listActions: () => this._actions.listActions(),
      invokeAction: (name, args) => this._actions.invoke(name, args),
      runAgent: (prompt, byokConfig) => this._runtime.run(prompt, byokConfig)
    }
  }

  _renderInitialState() {
    const audit = this._validator.auditManifest(this._manifest)
    const netAudit = this._validator.auditNetwork(
      this._network,
      this._manifest.networks[0].front_man
    )
    const specBadge = document.getElementById('badge-spec')
    specBadge.textContent = `MVP 0.3 Conformance: ${audit.score}% (${netAudit.agentCount} Agents)`

    this._renderSampleChips()
    this._renderActionList()
  }

  _renderSampleChips() {
    const container = document.getElementById('sample-chips')
    const queries = this._manifest.networks[0].sample_queries ?? []
    container.innerHTML = ''

    for (const query of queries) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'chip'
      button.textContent = query
      button.addEventListener('click', () => {
        document.getElementById('prompt-input').value = query
        this._executeCurrentPrompt()
      })
      container.appendChild(button)
    }
  }

  _renderActionList() {
    const list = document.getElementById('tool-list')
    list.innerHTML = ''
    for (const action of this._actions.listActions()) {
      const item = document.createElement('li')
      const suffix = action.effect === 'irreversible' ? ' (asks you first)' : ` (${action.effect})`
      item.innerHTML = `<code>${action.toolName}</code>${suffix} — ${action.description}`
      list.appendChild(item)
    }
  }

  _bindEvents() {
    document.getElementById('prompt-form').addEventListener('submit', (event) => {
      event.preventDefault()
      this._executeCurrentPrompt()
    })

    document.getElementById('prompt-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        this._executeCurrentPrompt()
      }
    })

    document.getElementById('btn-save-key').addEventListener('click', () => {
      this._saveByokProfile()
    })

    document.getElementById('btn-clear-key').addEventListener('click', () => {
      this._clearByokProfile()
    })

    document.getElementById('btn-test-pii').addEventListener('click', () => {
      const sample = (
        'Evaluate a $600 bounty taking 6 hours via USDC. ' +
        'Do not leak contact dev@example.com or key 0x' + 'a'.repeat(64)
      )
      document.getElementById('prompt-input').value = sample
      this._executeCurrentPrompt()
    })

    document.getElementById('btn-copy-json').addEventListener('click', async () => {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(this._lastStructuredJson)
      }
    })
  }

  _saveByokProfile() {
    const config = this._readByokConfig()
    try {
      window.localStorage.setItem(this._storageKey, JSON.stringify(config))
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    const modeLabel = config.apiKey ? 'BYOK_READY' : 'LOCAL_DETERMINISTIC'
    document.getElementById('badge-mode').textContent = `Mode: ${modeLabel}`
    document.getElementById('key-status').textContent = config.apiKey
      ? 'BYOK router key saved locally in origin storage.'
      : 'Running in zero-key deterministic mode.'
  }

  _clearByokProfile() {
    document.getElementById('router-key').value = ''
    try {
      window.localStorage.removeItem(this._storageKey)
    } catch {
      // Ignore storage errors.
    }
    document.getElementById('badge-mode').textContent = 'Mode: LOCAL_DETERMINISTIC'
    document.getElementById('key-status').textContent = 'Cleared saved BYOK key.'
  }

  _restoreSavedByokProfile() {
    try {
      const saved = window.localStorage.getItem(this._storageKey)
      if (!saved) {
        return
      }
      const parsed = JSON.parse(saved)
      if (parsed.baseUrl) {
        document.getElementById('router-url').value = parsed.baseUrl
      }
      if (parsed.model) {
        document.getElementById('router-model').value = parsed.model
      }
      if (parsed.apiKey) {
        document.getElementById('router-key').value = parsed.apiKey
        document.getElementById('badge-mode').textContent = 'Mode: BYOK_READY'
      }
    } catch {
      // Ignore malformed local storage state.
    }
  }

  async _executeCurrentPrompt() {
    const promptInput = document.getElementById('prompt-input')
    const prompt = promptInput.value.trim()
    if (!prompt) {
      return
    }

    const byokConfig = this._readByokConfig()
    const answerBox = document.getElementById('answer-output')
    answerBox.textContent = 'Running browser multi-agent network...'

    try {
      const outcome = await this._runtime.run(prompt, byokConfig)
      this._renderOutcome(outcome)
    } catch (error) {
      answerBox.textContent = `Execution Error: ${error.message}`
    }
  }

  _readByokConfig() {
    return {
      baseUrl: document.getElementById('router-url').value.trim(),
      model: document.getElementById('router-model').value.trim(),
      apiKey: document.getElementById('router-key').value.trim()
    }
  }

  _renderOutcome(outcome) {
    document.getElementById('answer-output').textContent = outcome.answer
    document.getElementById('badge-mode').textContent = `Mode: ${outcome.routerMode}`
    document.getElementById('budget-meter').textContent = (
      `Budget: ${outcome.stepsUsed} / ${this._network.max_steps * 2} trace steps · ` +
      `${outcome.toolCallsUsed} tool calls`
    )

    this._lastStructuredJson = JSON.stringify(outcome.structuredResult, null, 2)
    document.getElementById('structured-output').textContent = this._lastStructuredJson
    this._renderPrivacyBanner(outcome.privacyFindings)
    this._renderTrace(outcome.trace)
  }

  _renderPrivacyBanner(findings) {
    const banner = document.getElementById('privacy-banner')
    if (!findings || findings.length === 0) {
      banner.classList.add('hidden')
      banner.textContent = ''
      return
    }
    const summary = findings.map((item) => `${item.type} (${item.count})`).join(', ')
    banner.textContent = `Privacy Firewall redacted sensitive tokens prior to routing: ${summary}`
    banner.classList.remove('hidden')
  }

  _renderTrace(trace) {
    const list = document.getElementById('trace-list')
    list.innerHTML = ''
    for (const entry of trace) {
      const item = document.createElement('li')
      item.innerHTML = `<strong>${entry.agent}</strong> · <code>${entry.action}</code>`
      list.appendChild(item)
    }
  }

  _promptVisitorDialog({ title, body, allowLabel, denyLabel }) {
    const dialog = document.getElementById('consent-dialog')
    document.getElementById('consent-title').textContent = title
    document.getElementById('consent-message').textContent = body
    document.getElementById('consent-allow').textContent = allowLabel
    document.getElementById('consent-deny').textContent = denyLabel

    return new Promise((resolve) => {
      const onClose = () => {
        dialog.removeEventListener('close', onClose)
        resolve(dialog.returnValue === 'allow')
      }
      dialog.addEventListener('close', onClose)
      dialog.showModal()
    })
  }
}

const controller = new WorkspaceUiController()
controller.initialize().catch((error) => {
  const answerBox = document.getElementById('answer-output')
  if (answerBox) {
    answerBox.textContent = `Bootstrap failure: ${error.message}`
  }
})
