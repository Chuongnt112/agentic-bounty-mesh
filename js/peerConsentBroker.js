/**
 * Enforces cross-origin peer policies (closed/open) and explicit visitor consent
 * prior to contacting remote Open Agentic Web origins.
 */
export class PeerConsentBroker {
  constructor(manifest, consentProvider, fetchImpl) {
    this._manifest = manifest
    this._consentProvider = consentProvider
    this._fetch = fetchImpl
  }

  /**
   * Evaluate peer policy and fetch a remote manifest or network with visitor consent.
   */
  async fetchPeerManifest(rawUrl, requestPreview = '') {
    const parsedUrl = this._parseAndValidateUrl(rawUrl)
    const origin = parsedUrl.origin
    this._enforceDenyList(origin)

    const isAllowlisted = this._isOriginAllowlisted(origin)
    const policyMode = this._manifest?.peer_policy?.mode ?? 'closed'

    if (policyMode === 'deny') {
      throw new Error(`Peer policy denies external origin requests: ${origin}`)
    }

    if ((policyMode === 'closed' || policyMode === 'allowlist') && !isAllowlisted) {
      throw new Error(`Origin not in allowed_peers: ${origin}`)
    }

    const manifestUrl = this._resolveManifestUrl(parsedUrl)
    const approved = await this._requestConsent(
      manifestUrl,
      origin,
      isAllowlisted,
      requestPreview.slice(0, 140)
    )
    if (!approved) {
      return {
        status: 'CONSENT_DENIED',
        ok: false,
        url: manifestUrl,
        origin,
        manifest: null,
        reason: 'Visitor declined cross-origin partner request.'
      }
    }

    const response = await this._fetch(manifestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    })

    if (!response.ok) {
      throw new Error(`Remote peer returned HTTP ${response.status}`)
    }

    const payload = await response.json()
    return {
      status: 'FETCHED',
      ok: true,
      url: manifestUrl,
      origin,
      allowlisted: isAllowlisted,
      manifest: payload
    }
  }

  _resolveManifestUrl(parsedUrl) {
    if (parsedUrl.pathname.endsWith('agent-manifest.json')) {
      return parsedUrl.toString()
    }
    const basePath = parsedUrl.pathname.replace(/\/[^/]+$/, '/')
    return `${parsedUrl.origin}${basePath}agent-manifest.json`
  }

  _parseAndValidateUrl(rawUrl) {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error('Remote peer manifests must use HTTPS.')
    }
    return url
  }

  _enforceDenyList(origin) {
    const denied = Array.isArray(this._manifest?.peer_policy?.deny_origins)
      ? this._manifest.peer_policy.deny_origins
      : []
    if (denied.includes(origin)) {
      throw new Error(`Origin explicitly blocked by peer_policy.deny_origins: ${origin}`)
    }
  }

  _isOriginAllowlisted(origin) {
    const allowed = Array.isArray(this._manifest?.allowed_peers)
      ? this._manifest.allowed_peers
      : []
    return allowed.includes(origin)
  }

  async _requestConsent(url, origin, isAllowlisted, requestPreview) {
    if (typeof this._consentProvider !== 'function') {
      return false
    }
    return Boolean(await this._consentProvider({ url, origin, isAllowlisted, requestPreview }))
  }
}
