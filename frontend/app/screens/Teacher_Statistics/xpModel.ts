import type { StudentLogResponse } from '../../services/studentService'

const MAX_JAVA_INT = 2_147_483_647

export function grantError(amount: string, reason: string, currentXp: number): string | null {
  const value = Number(amount)
  if (!/^\d+$/.test(amount.trim()) || !Number.isSafeInteger(value) || value < 1) {
    return '경험치는 1 이상의 정수로 입력해 주세요.'
  }
  if (value > MAX_JAVA_INT - currentXp) return '누적 경험치의 범위를 초과합니다.'
  if (!reason.trim()) return '경험치 부여 사유를 입력해 주세요.'
  if (Array.from(reason.trim()).length > 50) return '사유는 50자 이내로 입력해 주세요.'
  return null
}

export function describeLog(log: StudentLogResponse): string {
  // StudentXpService uses focusRate for the grant amount only on period 0.
  if (log.classNo === 0) {
    const amount = log.focusRate
    const value = amount == null ? '지급량 확인 불가' : `${amount >= 0 ? '+' : ''}${amount} 경험치`
    return `특별 보상 (교사) | ${value}${log.reason ? ' · ' + log.reason : ''}`
  }
  if (log.focusRate == null) return log.subject || '수업 기록'
  const label = log.focusRate >= 90 ? '수업 집중 보너스' : '수업 집중도'
  return `${log.subject || '수업'} | ${label} ${log.focusRate}%`
}

export function logDate(log: StudentLogResponse): string {
  // Manual grants have a date but no start time. Do not invent midnight.
  return [log.date, log.startTime?.slice(0, 5)].filter(Boolean).join(' ')
}
