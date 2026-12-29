import { BountyMeshDomain } from './js/bountyMeshDomain.js'

/**
 * Registers AgenticBounty Mesh site actions with explicit effect classifications
 * (read vs irreversible) following the Worldwide Agentic Web MVP 0.3 contract.
 */
class SiteActions {
  static registerActions(actions, localManifest = null) {
    const domain = new BountyMeshDomain()
    actions.register(SiteActions.evaluateBountyRoiAction(domain))
    actions.register(SiteActions.screenScamRiskAction(domain))
    actions.register(SiteActions.auditManifestAction(domain, localManifest))
    actions.register(SiteActions.scaffoldManifestAction(domain))
    actions.register(SiteActions.sealDossierAction(domain))
  }

  static evaluateBountyRoiAction(domain) {
    return {
      name: 'evaluate_bounty_roi',
      description: 'Calculate net fee-adjusted take-home pay, hourly ROI, and zero-capital eligibility for a developer bounty.',
      effect: 'read',
      inputSchema: {
        type: 'object',
        required: ['title', 'reward_usd', 'estimated_hours'],
        properties: {
          title: { type: 'string', description: 'Short name of the bounty or job.' },
          reward_usd: { type: 'number', minimum: 0, description: 'Gross reward in USD.' },
          estimated_hours: { type: 'number', minimum: 0.5, description: 'Estimated effort in hours.' },
          capital_usd: { type: 'number', minimum: 0, description: 'Upfront capital required in USD.' },
          region_supported: { type: 'boolean', description: 'Whether the visitor country is supported.' },
          payment_method: { type: 'string', description: 'Payout rail such as USDC, Wise, Upwork, PayPal.' }
        }
      },
      execute: async (args) => domain.evaluateBountyRoi(args)
    }
  }

  static screenScamRiskAction(domain) {
    return {
      name: 'screen_scam_risk',
      description: 'Screen a freelance or Web3 posting deterministically for fake-interview malware traps and upfront deposit scams.',
      effect: 'read',
      inputSchema: {
        type: 'object',
        properties: {
          client_spent_usd: { type: 'number', minimum: 0, description: 'Historical client spend in USD.' },
          hire_rate_pct: { type: 'number', minimum: 0, maximum: 100, description: 'Client hire rate percentage.' },
          offered_hourly_usd: { type: 'number', minimum: 0, description: 'Advertised hourly rate in USD.' },
          account_age_days: { type: 'number', minimum: 0, description: 'Client account age in days.' },
          asks_to_run_unverified_repo: { type: 'boolean', description: 'Whether client asks candidate to run an unvetted repository.' },
          asks_upfront_deposit: { type: 'boolean', description: 'Whether posting requests an upfront deposit.' }
        }
      },
      execute: async (args) => domain.screenScamRisk(args ?? {})
    }
  }

  static auditManifestAction(domain, localManifest) {
    return {
      name: 'audit_agent_manifest',
      description: 'Audit this site manifest or a provided manifest JSON object against Worldwide Agentic Web MVP 0.3 rules.',
      effect: 'read',
      inputSchema: {
        type: 'object',
        properties: {
          manifest: { type: 'object', description: 'Optional manifest JSON object; defaults to this site manifest.' }
        }
      },
      execute: async (args) => domain.auditManifest(args?.manifest ?? localManifest)
    }
  }

  static scaffoldManifestAction(domain) {
    return {
      name: 'scaffold_agent_manifest',
      description: 'Generate a compliant Worldwide Agentic Web MVP 0.3 agent-manifest.json for a brand and network.',
      effect: 'read',
      inputSchema: {
        type: 'object',
        required: ['brand'],
        properties: {
          brand: { type: 'string', description: 'Site or product brand name.' },
          network_name: { type: 'string', description: 'ASCII slug for the network.' },
          description: { type: 'string', description: 'Short purpose of the network.' }
        }
      },
      execute: async (args) => domain.scaffoldManifest(args ?? {})
    }
  }

  static sealDossierAction(domain) {
    return {
      name: 'seal_submission_dossier',
      description: 'Irreversibly seal a submission dossier record with a Web Crypto SHA-256 digest after explicit visitor confirmation.',
      effect: 'irreversible',
      inputSchema: {
        type: 'object',
        required: ['opportunity_id', 'title'],
        properties: {
          opportunity_id: { type: 'string', description: 'Opportunity identifier such as OPP-011.' },
          title: { type: 'string', description: 'Submission title.' },
          expected_reward_usd: { type: 'number', minimum: 0, description: 'Expected prize or reward in USD.' },
          target_region: { type: 'string', description: 'ISO region code such as VN.' }
        }
      },
      execute: async (args) => domain.sealSubmissionDossier(args ?? {})
    }
  }
}

export function registerActions(actions, localManifest = null) {
  SiteActions.registerActions(actions, localManifest)
}

