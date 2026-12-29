import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AgentGraphRuntime } from '../js/agentRuntime.js'
import { LlmRouterClient } from '../js/llmRouterClient.js'
import { ManifestValidator } from '../js/manifestValidator.js'
import { PeerConsentBroker } from '../js/peerConsentBroker.js'
import { PrivacyFirewall } from '../js/privacyFirewall.js'
import { SiteActionRegistry } from '../js/siteActionRegistry.js'
import { registerActions } from '../site-actions.js'

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')

class OpenAgenticWebTestSuite {
  async runAll() {
    const manifest = await this._loadJson('agent-manifest.json')
    const network = await this._loadJson('agentic_bounty_mesh.network.json')

    await this._testManifestAndNetworkConformance(manifest, network)
    await this._testPrivacyFirewallRedaction()
    await this._testPeerConsentEnforcement(manifest)
    await this._testIrreversibleActionConfirmation(manifest)
    await this._testRuntimeDeterministicAndByokToolCalling(manifest, network)
    console.log('ALL OPEN AGENTIC WEB CONFORMANCE & RUNTIME TESTS PASSED')
  }

  async _loadJson(relativePath) {
    const content = await readFile(resolve(ROOT_DIR, relativePath), 'utf-8')
    return JSON.parse(content)
  }

  async _testManifestAndNetworkConformance(manifest, network) {
    const validator = new ManifestValidator()
    const manifestAudit = validator.auditManifest(manifest)
    const networkAudit = validator.auditNetwork(network, manifest.networks[0].front_man)

    assert.equal(manifestAudit.conformant, true, 'Manifest must be 100% conformant')
    assert.equal(manifestAudit.score, 100, 'Manifest score must equal 100')
    assert.equal(networkAudit.valid, true, 'Neuro SAN network graph must be valid')
    assert.equal(networkAudit.agentCount, 4, 'Expected 4 Neuro SAN agents in network')
  }

  async _testPrivacyFirewallRedaction() {
    const firewall = new PrivacyFirewall()
    const raw = `Contact alice@example.com with key 0x${'f'.repeat(64)} and sk-secret1234567890abcdef`
    const result = firewall.scrub(raw)

    assert.equal(result.redacted, true)
    assert.equal(result.sanitizedText.includes('alice@example.com'), false)
    assert.equal(result.sanitizedText.includes('0xffffffff'), false)
    assert.equal(result.sanitizedText.includes('sk-secret'), false)
    assert.equal(result.findings.length >= 3, true)
  }

  async _testPeerConsentEnforcement(manifest) {
    let fetchCalled = false
    const mockFetch = async () => {
      fetchCalled = true
      return { ok: true, json: async () => manifest }
    }

    const denyBroker = new PeerConsentBroker(manifest, async () => false, mockFetch)
    const deniedOutcome = await denyBroker.fetchPeerManifest(
      'https://jdz-green.github.io/bounty-desk/bounty_desk'
    )
    assert.equal(deniedOutcome.status, 'CONSENT_DENIED')
    assert.equal(fetchCalled, false, 'Fetch must never run when consent is denied')

    const allowBroker = new PeerConsentBroker(manifest, async () => true, mockFetch)
    const allowedOutcome = await allowBroker.fetchPeerManifest(
      'https://jdz-green.github.io/bounty-desk/bounty_desk'
    )
    assert.equal(allowedOutcome.status, 'FETCHED')
    assert.equal(fetchCalled, true)
  }

  async _testIrreversibleActionConfirmation(manifest) {
    const denyRegistry = new SiteActionRegistry(async () => false)
    registerActions(denyRegistry, manifest)
    const cancelled = await denyRegistry.invoke('seal_submission_dossier', {
      opportunity_id: 'OPP-011',
      title: 'Test Seal'
    })
    assert.equal(cancelled.status, 'cancelled')
    assert.equal(cancelled.ok, false)

    const allowRegistry = new SiteActionRegistry(async () => true)
    registerActions(allowRegistry, manifest)
    const sealed = await allowRegistry.invoke('seal_submission_dossier', {
      opportunity_id: 'OPP-011',
      title: 'Test Seal'
    })
    assert.equal(sealed.status, 'succeeded')
    assert.equal(sealed.sealed, true)
    assert.equal(sealed.dossierHash.length, 64)
  }

  async _testRuntimeDeterministicAndByokToolCalling(manifest, network) {
    const firewall = new PrivacyFirewall()
    const actions = new SiteActionRegistry(async () => true)
    registerActions(actions, manifest)
    const mockFetch = async () => ({ ok: true, json: async () => manifest })
    const peerBroker = new PeerConsentBroker(manifest, async () => true, mockFetch)

    let byokTurn = 0
    const mockByokFetch = async () => {
      byokTurn += 1
      if (byokTurn === 1) {
        return {
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_1',
                      type: 'function',
                      function: {
                        name: 'website_screen_scam_risk',
                        arguments: JSON.stringify({
                          offered_hourly_usd: 125,
                          client_spent_usd: 0,
                          hire_rate_pct: 0,
                          asks_to_run_unverified_repo: true
                        })
                      }
                    }
                  ]
                }
              }
            ]
          })
        }
      }
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Scam screen complete: BLOCK verdict confirmed.'
              }
            }
          ]
        })
      }
    }

    const runtime = new AgentGraphRuntime(
      network,
      actions,
      firewall,
      peerBroker,
      new LlmRouterClient(mockByokFetch),
      manifest
    )

    const deterministic = await runtime.run(
      'Evaluate $500 bounty taking 5 hours paid in USDC, leak test@domain.com'
    )
    assert.equal(deterministic.intent, 'EVALUATE_BOUNTY')
    assert.equal(deterministic.structuredResult.eligible, true)
    assert.equal(deterministic.privacyFindings.length, 1)

    const byokRun = await runtime.run('Check this posting for scam risk.', {
      baseUrl: 'https://api.otari.ai/api/v1',
      apiKey: 'fake-test-key',
      model: 'gpt-4o-mini'
    })
    assert.equal(byokRun.routerMode, 'BYOK_LIVE')
    assert.equal(byokRun.structuredResult.verdict, 'BLOCK')
    assert.equal(byokRun.answer.includes('BLOCK'), true)
  }
}

const suite = new OpenAgenticWebTestSuite()
suite.runAll()
