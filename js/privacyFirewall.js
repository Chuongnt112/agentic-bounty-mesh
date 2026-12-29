/**
 * Privacy firewall scanning and scrubbing PII and cryptographic secrets
 * before outbound peer or BYOK LLM router transmission.
 */
export class PrivacyFirewall {
  constructor() {
    this._rules = [
      {
        label: 'EVM_PRIVATE_KEY',
        pattern: /\b0x[a-fA-F0-9]{64}\b/g,
        replacement: '[REDACTED_PRIVATE_KEY]'
      },
      {
        label: 'API_SECRET_KEY',
        pattern: /\b(?:sk|pk|ghp|gho|xoxb|AIza)[-_A-Za-z0-9]{16,}\b/g,
        replacement: '[REDACTED_API_KEY]'
      },
      {
        label: 'BEARER_TOKEN',
        pattern: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
        replacement: 'Bearer [REDACTED_TOKEN]'
      },
      {
        label: 'EMAIL_ADDRESS',
        pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
        replacement: '[REDACTED_EMAIL]'
      },
      {
        label: 'PHONE_NUMBER',
        pattern: /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}\b/g,
        replacement: '[REDACTED_PHONE]'
      }
    ]
  }

  /**
   * Redact all sensitive patterns from input text and report findings.
   */
  scrub(text) {
    const source = String(text ?? '')
    let sanitized = source
    const findings = []

    for (const rule of this._rules) {
      const matches = sanitized.match(rule.pattern)
      if (matches && matches.length > 0) {
        findings.push({
          type: rule.label,
          count: matches.length
        })
        sanitized = sanitized.replace(rule.pattern, rule.replacement)
      }
    }

    return {
      sanitizedText: sanitized,
      redacted: findings.length > 0,
      findings
    }
  }
}

