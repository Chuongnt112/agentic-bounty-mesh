# AgenticBounty Mesh

**Browser-First Open Agentic Web Node (`worldwide-agentic-web-mvp-0.3`)** for cross-border developer bounty ROI evaluation, deterministic freelance/Web3 scam screening, Open Agentic Web conformance auditing, and Web Crypto SHA-256 submission sealing.

## Stage 1 Conformance Verified

Verified directly against Cognizant's official Stage 1 conformance checker (`node conformance/check_site.mjs`):

- **Published Files (`S1, M1–M5, L1, N1–N12, F1, R1`):** `PASS` — valid `agent-manifest.json`, Neuro SAN `agentic_bounty_mesh.network.json` (4 agents + 5 grounded site actions), `links.json`, CORS headers, deny-by-default `sly_data` allow-lists (`dossier_hash`, `target_region`), and reference runtime load verified.
- **Browser Runtime (`P1, P3, P4, P5, P6`):** `PASS` — executes `bounty_coordinator` in-browser via BYOK OpenAI/Mozilla Otari router, invokes grounded `website_*` actions, enforces explicit visitor confirmation before irreversible actions (`website_seal_submission_dossier`) and cross-origin partner calls (`Bounty Desk`), and never forwards visitor keys outside the LLM router.

## Architecture

- `agent-manifest.json` — Public site manifest declaring networks, BYOK router (`https://api.otari.ai/api/v1`), `closed` peer policy, and site action effects.
- `agentic_bounty_mesh.network.json` — Declarative Neuro SAN 4-agent network (`bounty_coordinator`, `roi_evaluator`, `scam_guard`, `spec_auditor`) with explicit `sly_data` allow rules and linked partner `https://jdz-green.github.io/bounty-desk/bounty_desk`.
- `site-actions.js` — Local site action catalog (`4 read` + `1 irreversible` Web Crypto SHA-256 sealer).
- `bridge/bridge-actions.js` & `bridge/action-bridge.html` — Cross-origin action bridge sharing read-only `evaluate_bounty_roi` and `screen_scam_risk` with any peer (`callerOrigins: ["*"]`).
- `js/` — Zero-dependency OOP/SOLID ES modules (`PrivacyFirewall`, `ManifestValidator`, `PeerConsentBroker`, `BountyMeshDomain`, `SiteActionRegistry`, `LlmRouterClient`, `AgentGraphRuntime`, `WorkspaceUiController`).

## Run Locally & Test

```bash
node tests/test_runtime.mjs
python3 -m http.server 8080
```

## License

MIT

