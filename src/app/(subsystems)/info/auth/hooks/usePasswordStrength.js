import { getPasswordChecks, getPasswordStrength, isPasswordValid } from '@/lib/passwordPolicy'

export function usePasswordStrength(password = '') {
  const checks = getPasswordChecks(password)
  const score = checks.filter((check) => check.valid).length
  const strength = getPasswordStrength(password)

  return {
    score,
    feedback: checks.filter((check) => !check.valid).map((check) => check.label),
    strengthLabel: strength.label,
    strengthColor: score === checks.length ? 'bg-emerald-500' : score >= 3 ? 'bg-amber-500' : 'bg-red-500',
    isValid: isPasswordValid(password),
  }
}
