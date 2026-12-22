const test = require('node:test')
const assert = require('node:assert/strict')
const { loadTs } = require('./load-ts.cjs')

const { describeLog, grantError, logDate } = loadTs('app/screens/Teacher_Statistics/xpModel.ts')

function service(client) {
  return loadTs('app/services/studentService.ts', {
    '../api/api': { __esModule: true, default: client },
  })
}

test('교사 보상은 교시 0에 담긴 경험치와 사유를 표시한다', () => {
  const log = { classNo: 0, focusRate: 30, reason: '친구 돕기', date: '2026-01-20', startTime: null }
  assert.match(describeLog(log), /\+30 경험치.*친구 돕기/)
  assert.doesNotMatch(describeLog(log), /%/)
  assert.equal(logDate(log), '2026-01-20')
})

test('집중도는 수업 기록에서만 백분율로 표현하고 실제 0과 누락을 구분한다', () => {
  const log = { classNo: 2, subject: '수학', focusRate: 93 }
  assert.match(describeLog(log), /수학.*93%/)
  assert.match(describeLog({ ...log, focusRate: 0 }), /0%/)
  assert.doesNotMatch(describeLog({ ...log, focusRate: null }), /0%/)
  assert.match(describeLog({ classNo: 0, focusRate: null }), /확인 불가/)
  assert.match(describeLog({ classNo: 0, focusRate: 0 }), /\+0 경험치/)
})

test('지급량은 양의 정수이고 지급 후에도 서버 정수 범위에 있어야 한다', () => {
  for (const value of ['0', '-1', '1.5', '1e4', '0x10', 'Infinity', '', '  ', '2147483648']) {
    assert.ok(grantError(value, '발표', 0), value)
  }
  assert.ok(grantError('2', '발표', 2147483646))
  assert.equal(grantError(' 1 ', '발표', 2147483646), null)
})

test('지급 사유는 공백을 제외하고 1자에서 50자까지 허용한다', () => {
  assert.ok(grantError('30', '  ', 480))
  assert.ok(grantError('30', '가'.repeat(51), 480))
  assert.equal(grantError('30', '가'.repeat(50), 480), null)
})

test('PATCH 요청에서 받은 점수와 레벨을 그대로 반환한다', async () => {
  const calls = []
  const updated = { currentLevel: 2, currentXp: 510, reason: '발표' }
  const { giveStudentXp } = service({
    async patch(path, data) {
      calls.push([path, data])
      return { data: updated }
    },
  })
  assert.deepEqual(await giveStudentXp(11, 22, 30, '발표'), updated)
  assert.deepEqual(calls, [['/classes/11/students/22/xp/give', { amount: 30, reason: '발표' }]])
})

test('누락된 갱신 결과를 성공으로 간주하거나 지급을 다시 요청하지 않는다', async () => {
  let attempts = 0
  const { giveStudentXp } = service({
    async patch() {
      attempts++
      return { data: { currentXp: 510 } }
    },
  })
  await assert.rejects(giveStudentXp(11, 22, 30, '발표'), /경험치/)
  assert.equal(attempts, 1)
})

test('빈 목록은 정상이며 잘못된 응답과 구별한다', async () => {
  let data = []
  const api = service({ get: async () => ({ data }) })
  assert.deepEqual(await api.getStudentsByClass(1), [])
  assert.deepEqual(await api.getStudentLogs(1, 2), [])
  for (data of [null, {}, 'error', [null]]) {
    await assert.rejects(api.getStudentLogs(1, 2))
    await assert.rejects(api.getStudentsByClass(1))
    await assert.rejects(api.getStudentXp(1, 2))
  }
})
