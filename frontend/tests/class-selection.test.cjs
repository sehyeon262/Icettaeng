const test = require('node:test');
const assert = require('node:assert/strict');
const { configureStore } = require('@reduxjs/toolkit');
const { loadTs } = require('./load-ts.cjs');

const orders = ['123', '132', '213', '231', '312', '321'];
const measure = process.argv[2] === '--measure';
const file = (measure && process.argv[3]) || 'app/store/slices/classSlice.ts';

function setup() {
  const requests = [];
  const actions = loadTs(file, {
    '../../services/classService': {
      getSpecificClass: classId => new Promise((resolve, reject) => {
        requests.push({ classId, resolve, reject });
      }),
      deleteClassAPI: async () => {},
    },
  });
  const { dispatch, getState } = configureStore({ reducer: actions.default });
  const fetch = id => {
    const pending = dispatch(actions.fetchClassDetail(id));
    const request = requests.at(-1);
    return {
      async finish(inviteCode, classId = request.classId) {
        request.resolve({ classId, inviteCode });
        await pending;
      },
      async fail() {
        request.reject(new Error('조회 실패'));
        await pending;
      },
    };
  };
  return { fetch, getState, dispatch, ...actions };
}

async function replay(order) {
  const { fetch, getState } = setup();
  const pending = [fetch(1), fetch(2), fetch(1)];
  const codes = ['A-old', 'B', 'A-new'];
  let staleCommits = 0;
  for (const step of order) {
    const i = Number(step) - 1;
    const previous = getState();
    await pending[i].finish(codes[i]);
    if (i !== 2 && previous !== getState()) staleCommits++;
  }
  const { selectedClassId, selectedClassDetail } = getState();
  return { order, staleCommits, selectedClassId, code: selectedClassDetail?.inviteCode };
}

if (measure) {
  Promise.all(orders.map(replay)).then(results => {
    console.log(JSON.stringify({
      results,
      observedFinalStale: results.filter(r => r.code !== 'A-new').length,
      observedStaleCommits: results.reduce((sum, r) => sum + r.staleCommits, 0),
    }, null, 2));
  });
} else {
  for (const order of orders) {
    test('A → B → A 응답 순서 ' + order + '에서 마지막 A만 반영한다', async () => {
      assert.deepEqual(await replay(order), { order, staleCommits: 0, selectedClassId: 1, code: 'A-new' });
    });
  }

  test('이전 요청 실패는 현재 조회의 로딩과 성공 결과를 변경하지 않는다', async () => {
    const { fetch, getState } = setup();
    const oldA = fetch(1);
    const oldB = fetch(2);
    const latest = fetch(1);
    await oldA.fail();
    assert.equal(getState().loading, true);
    assert.equal(getState().error, null);
    await latest.finish('A-new');
    const completed = getState();
    await oldB.fail();
    assert.equal(getState(), completed);
  });

  test('최신 요청 실패 후 늦은 성공이 기존 선택과 오류를 덮지 않는다', async () => {
    const { fetch, getState } = setup();
    await fetch(3).finish('C');
    const first = fetch(1);
    await fetch(2).fail();
    await first.finish('A-old');
    assert.equal(getState().error, '조회 실패');
    assert.equal(getState().selectedClassId, 3);
    assert.equal(getState().loading, false);
  });

  test('요청과 다른 반을 반환하면 선택하지 않는다', async () => {
    const { fetch, getState } = setup();
    await fetch(1).finish('B', 2);
    assert.equal(getState().selectedClassId, null);
    assert.ok(getState().error);
  });

  test('선택한 반을 삭제하면 진행 중인 같은 반의 응답도 무시한다', async () => {
    const { fetch, getState, dispatch, deleteClass } = setup();
    await fetch(1).finish('A');
    const pending = fetch(1);
    await dispatch(deleteClass(1));
    await pending.finish('A-old');
    assert.equal(getState().selectedClassId, null);
    assert.equal(getState().selectedClassDetail, null);
    assert.equal(getState().loading, false);
  });

  test('다른 반을 삭제해도 현재 선택과 새 조회는 유지된다', async () => {
    const { fetch, getState, dispatch, deleteClass } = setup();
    await fetch(1).finish('A');
    const pending = fetch(2);
    await dispatch(deleteClass(3));
    assert.equal(getState().selectedClassId, 1);
    assert.equal(getState().loading, true);
    await pending.finish('B');
    assert.equal(getState().selectedClassDetail.inviteCode, 'B');
  });

  test('삭제 실패 시 선택한 반을 유지한다', async () => {
    const { fetch, getState, dispatch, deleteClass } = setup();
    await fetch(1).finish('A');
    dispatch(deleteClass.rejected(null, 'delete-1', 1, '삭제 실패'));
    assert.equal(getState().selectedClassId, 1);
    assert.equal(getState().selectedClassDetail.inviteCode, 'A');
  });

  test('직접 선택 시 이전 반의 상세 정보와 늦게 도착한 응답을 제거한다', async () => {
    const { fetch, getState, dispatch, selectClass } = setup();
    await fetch(1).finish('A');
    const previous = fetch(1);
    dispatch(selectClass(2));
    await previous.finish('A-old');
    assert.equal(getState().selectedClassId, 2);
    assert.equal(getState().selectedClassDetail, null);
    await fetch(2).finish('B');
    assert.equal(getState().selectedClassDetail.inviteCode, 'B');
  });
}
