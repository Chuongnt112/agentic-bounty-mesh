import { ManifestValidator } from './manifestValidator.js'

/**
 * Pure domain logic shared between local site actions (site-actions.js)
 * and cross-origin partner read actions (bridge/bridge-actions.js).
 */
export class BountyMeshDomain {
  constructor() {
    this._validator = new ManifestValidator()
    this._feeRates = {
      USDC: 0.005,
      Wise: 0.01,
      Upwork: 0.12,
      PayPal: 0.045,
      Stripe: 0.035,
      Payoneer: 0.03,
      ETH: 0.01
    }
  }

  /**
   * Evaluate gross and net fee-adjusted ROI for a developer bounty.
   */
  evaluateBountyRoi(args) {
    const gross = Math.max(0, Number(args.reward_usd ?? 0))
    const hours = Math.max(0.5, Number(args.estimated_hours ?? 6))
    const capital = Math.max(0, Number(args.capital_usd ?? 0))
    const regionSupported = args.region_supported !== false
    const rail = String(args.payment_method ?? 'USDC')
    const feeRate = this._lookupFeeRate(rail)
    const netUsd = Number((gross * (1 - feeRate)).toFixed(2))
    const hourlyNetUsd = Number((netUsd / hours).toFixed(2))
    const eligible = regionSupported && capital === 0 && gross > 0
    const score = this._computeScore(eligible, hourlyNetUsd, feeRate)

    return {
      ok: true,
      title: String(args.title ?? 'Developer Bounty'),
      eligible,
      grossRewardUsd: gross,
      estimatedFeePct: Number((feeRate * 100).toFixed(2)),
      netTakeHomeUsd: netUsd,
      hourlyNetUsd,
      capitalRequiredUsd: capital,
      paymentMethod: rail,
      score,
      verdict: this._deriveVerdict(eligible, score)
    }
  }

  /**
   * Deterministic scam-risk screener for freelance and Web3 job postings.
   */
  screenScamRisk(args) {
    const flags = []
    const spent = Number(args.client_spent_usd ?? 0)
    const hireRate = Number(args.hire_rate_pct ?? 0)
    const hourlyRate = Number(args.offered_hourly_usd ?? 0)
    const accountAgeDays = Number(args.account_age_days ?? 30)
    const asksRunRepo = Boolean(args.asks_to_run_unverified_repo)
    const asksDeposit = Boolean(args.asks_upfront_deposit)

    if (asksDeposit) {
      flags.push('CRITICAL: Requests upfront deposit or unlock fee')
    }
    if (asksRunRepo && spent === 0) {
      flags.push('CRITICAL: Zero-spend client asks candidate to execute unvetted repo/binary')
    }
    if (hourlyRate >= 85 && spent === 0 && hireRate === 0) {
      flags.push('HIGH: Anomalously high hourly rate ($85+/hr) from $0-spent, 0% hire-rate account')
    }
    if (accountAgeDays < 14 && spent === 0) {
      flags.push('MEDIUM: Newly created client account (<14 days) with no payment history')
    }

    const riskLevel = this._classifyRisk(flags)
    return {
      ok: true,
      verdict: riskLevel,
      flagCount: flags.length,
      flags,
      recommendation: this._riskAdvice(riskLevel)
    }
  }

  /**
   * Audit an Open Agentic Web manifest object for MVP 0.3 conformance.
   */
  auditManifest(manifest) {
    const result = this._validator.auditManifest(manifest)
    return { ok: true, ...result }
  }

  /**
   * Scaffold a valid MVP Profile 0.3 manifest and self-audit it.
   */
  scaffoldManifest(args) {
    const brand = String(args.brand ?? 'Open Agentic Site').trim()
    const slug = String(args.network_name ?? brand)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_|_$/g, '') || 'custom_agent_network'

    const manifest = {
      brand,
      spec_profile: 'worldwide-agentic-web-mvp-0.3',
      networks: [
        {
          name: slug,
          front_man: `${slug}_orchestrator`,
          hocon: `./${slug}.network.json`,
          description: String(args.description ?? `Portable browser-first agent network for ${brand}.`),
          tags: ['agentified-website', 'open-agentic-web'],
          sample_queries: [`Describe the capabilities exposed by ${brand}.`]
        }
      ],
      llm_router: {
        base_url: 'https://api.otari.ai/api/v1',
        byok_router: 'https://api.otari.ai/api/v1',
        mock: false
      },
      allowed_peers: ['https://worldwideagenticweb.org'],
      peer_policy: {
        mode: 'closed',
        deny_origins: [],
        note: 'Calls only partner origins listed in allowed_peers after visitor consent.'
      },
      agent_mcp: {
        protocol: 'nsdeploy-agent-mcp/v1',
        network: slug,
        front_man: `${slug}_orchestrator`,
        available: false,
        reason: 'Static browser-first bundle.'
      }
    }

    const audit = this._validator.auditManifest(manifest)
    return { ok: true, manifest, audit }
  }

  /**
   * Compute a verifiable SHA-256 digest over a submission dossier using Web Crypto.
   */
  async sealSubmissionDossier(args) {
    const record = {
      opportunityId: String(args.opportunity_id ?? 'OPP-011'),
      title: String(args.title ?? 'Open Agentic Web Submission'),
      expectedRewardUsd: Number(args.expected_reward_usd ?? 2000),
      targetRegion: String(args.target_region ?? 'VN'),
      sealedAt: new Date().toISOString()
    }
    const canonical = JSON.stringify(record)
    const digestHex = await this._sha256Hex(canonical)

    return {
      ok: true,
      sealed: true,
      dossierHash: digestHex,
      record
    }
  }

  _lookupFeeRate(rail) {
    for (const [name, rate] of Object.entries(this._feeRates)) {
      if (rail.toLowerCase().includes(name.toLowerCase())) {
        return rate
      }
    }
    return 0.05
  }

  _computeScore(eligible, hourlyNetUsd, feeRate) {
    if (!eligible) {
      return 20
    }
    const ratePoints = Math.min(60, hourlyNetUsd * 0.85)
    const railPoints = Math.max(10, Math.round((1 - feeRate) * 35))
    return Math.min(100, Math.round(ratePoints + railPoints + 5))
  }

  _deriveVerdict(eligible, score) {
    if (!eligible) {
      return 'REJECTED_BY_POLICY'
    }
    if (score >= 82) {
      return 'HIGH_PRIORITY_EXECUTE'
    }
    if (score >= 60) {
      return 'VIABLE_BACKLOG'
    }
    return 'LOW_EFFICIENCY'
  }

  _classifyRisk(flags) {
    if (flags.some((item) => item.startsWith('CRITICAL') || item.startsWith('HIGH'))) {
      return 'BLOCK'
    }
    if (flags.length > 0) {
      return 'CAUTION'
    }
    return 'ALLOW'
  }

  _riskAdvice(level) {
    if (level === 'BLOCK') {
      return 'Do not apply or execute third-party repositories. High probability of scam or malware trap.'
    }
    if (level === 'CAUTION') {
      return 'Require funded Escrow or Hourly Protection before starting work.'
    }
    return 'No automated scam signals detected. Proceed with standard milestone verification.'
  }

  async _sha256Hex(text) {
    const encoder = new TextEncoder()
    const data = encoder.encode(text)
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  }
}
