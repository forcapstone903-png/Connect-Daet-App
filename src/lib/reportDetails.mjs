export function normalizeReportDetails(reason, description) {
  return {
    reason: String(reason ?? '').trim(),
    description: String(description ?? '').trim(),
  }
}

export function isValidReportDetails({ reason, description }) {
  return reason.length > 0
    && reason.length <= 120
    && description.length >= 20
    && description.length <= 2000
}
