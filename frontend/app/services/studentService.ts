import client from '../api/api'

export interface StudentItem {
  studentId: number
  studentName: string
  studentNumber: number
  deviceUuid: string | null
}

export interface StudentDetail {
  studentId: number
  name: string
  studentNumber: number
  deviceUuid: string | null
  exp: number
  level: number
}

export interface StudentLogResponse {
  logId: number
  date: string
  subject: string | null
  classNo: number | null
  focusRate: number | null
  reason: string | null
  startTime: string | null
  endTime: string | null
}

export const getStudentLogs = async (
  classId: number,
  studentId: number
): Promise<StudentLogResponse[]> => {
  const response = await client.get(
    `/classes/${classId}/students/${studentId}/logs`
  )
  if (!Array.isArray(response.data) || !response.data.every(log => Number.isSafeInteger(log?.logId))) {
    throw new Error('학생 기록 응답 형식을 확인해 주세요.')
  }
  return response.data
}

export const getStudentsByClass = async (
  classId: number
): Promise<StudentItem[]> => {
  const response = await client.get(`/classes/${classId}/students`)
  if (!Array.isArray(response.data) || !response.data.every(item =>
    Number.isSafeInteger(item?.studentId) && item.studentId > 0 &&
    typeof item.studentName === 'string' && Number.isSafeInteger(item.studentNumber)
  )) {
    throw new Error('학생 목록 응답 형식을 확인해 주세요.')
  }
  return response.data
}

export const getStudentDetail = async (
  classId: number,
  studentId: number
): Promise<StudentDetail> => {
  const response = await client.get(
    `/classes/${classId}/students/${studentId}`
  )
  return response.data
}

export interface StudentXpResponse {
  currentLevel: number
  currentXp: number
  reason: string
}

function readXp(data: StudentXpResponse): StudentXpResponse {
  if (!Number.isSafeInteger(data?.currentLevel) || data.currentLevel < 1 ||
      !Number.isSafeInteger(data.currentXp) || data.currentXp < 0) {
    throw new Error('학생 경험치 응답 형식을 확인해 주세요.')
  }
  return data
}

export const giveStudentXp = async (
  classId: number,
  studentId: number,
  amount: number,
  reason: string
): Promise<StudentXpResponse> => {
  const response = await client.patch(
    `/classes/${classId}/students/${studentId}/xp/give`,
    { amount, reason }
  )
  return readXp(response.data)
}

export const getStudentXp = async (
  classId: number,
  studentId: number
): Promise<StudentXpResponse> => {
  const response = await client.get(
    `/classes/${classId}/students/${studentId}/xp`
  )
  return readXp(response.data)
}
