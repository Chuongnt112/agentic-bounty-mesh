import { BountyMeshDomain } from '../js/bountyMeshDomain.js'

/**
 * Exposes read-only verification actions to any calling Open Agentic Website
 * over the browser action bridge (never exposing irreversible writes to "*").
 */
class BridgeActions {
  static CALLERS = ['*']

  static registerActions(actions) {
    const domain = new BountyMeshDomain()
    actions.register({
      name: 'evaluate_bounty_roi',
      description: 'Compute fee-adjusted net ROI and zero-capital eligibility for a developer bounty.',
      effect: 'read',
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: 'object',
        required: ['title', 'reward_usd', 'estimated_hours'],
        properties: {
          title: { type: 'string' },
          reward_usd: { type: 'number', minimum: 0 },
          estimated_hours: { type: 'number', minimum: 0.5 },
          capital_usd: { type: 'number', minimum: 0 },
          region_supported: { type: 'boolean' },
          payment_method: { type: 'string' }
        }
      },
      execute: async (args) => domain.evaluateBountyRoi(args)
    })

    actions.register({
      name: 'screen_scam_risk',
      description: 'Return ALLOW, CAUTION, or BLOCK risk verdict for a freelance or Web3 job posting.',
      effect: 'read',
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: 'object',
        properties: {
          client_spent_usd: { type: 'number', minimum: 0 },
          hire_rate_pct: { type: 'number', minimum: 0, maximum: 100 },
          offered_hourly_usd: { type: 'number', minimum: 0 },
          account_age_days: { type: 'number', minimum: 0 },
          asks_to_run_unverified_repo: { type: 'boolean' },
          asks_upfront_deposit: { type: 'boolean' }
        }
      },
      execute: async (args) => domain.screenScamRisk(args ?? {})
    })
  }
}

export function registerActions(actions) {
  BridgeActions.registerActions(actions)
}

