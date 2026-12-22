/* global __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { configureStore } = require('@reduxjs/toolkit');

// 실제 Redux 코드에 통신·기기 모듈만 대체해 연결한다.
function moduleFrom(file, deps) {
  const fileName = path.resolve(__dirname, '..', 'app/store', file);
  const { outputText } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const resolve = key => Object.hasOwn(deps, key) ? deps[key] : require(key);
  new Function('exports', 'require', 'module', outputText)(mod.exports, resolve, mod);
  return mod.exports;
}

const char = 'CHARACTER';
const bg = 'BACKGROUND';
const assets = { 5: { category: char }, 6: { category: char }, 7: { category: char },
  1: { category: bg }, 2: { category: bg }, 3: { category: bg } };
const catalog = category => (category === char ? [5, 6, 7] : [1, 2, 3]).map(n => ({
  themeId: n + 100, assetUrl: String(n), name: String(n), category,
  unlocked: n !== 7, equipped: n === 5,
}));
const api = {};
const auth = moduleFrom('slices/authSlice.ts', {
  '../../api/api': api, 'expo-secure-store': {}, 'react-native': {}, '../../services/device': {},
});
const themes = moduleFrom('slices/themeSlice.ts', {
  '../../api/api': api, './authSlice': auth, '../../../assets/themes/itemData': assets,
});

function deferred() {
  let done, fail;
  const promise = new Promise((resolve, reject) => { done = resolve; fail = reject; });
  return { promise, done, fail };
}

function setup() {
  const store = configureStore({ reducer: { auth: auth.default, theme: themes.default } });
  const writes = [];
  api.get = async url => ({ data: catalog(url.endsWith('characters') ? char : bg) });
  api.patch = async (...args) => writes.push(args);
  const login = studentId => store.dispatch(auth.loginStudent.fulfilled({ data: { studentId } }));
  login(1);
  return {
    login, store, writes, state: () => store.getState().theme,
    list: (category, studentId = 1) => store.dispatch(themes.fetchThemes({ category, studentId })),
    equip: (category, id, studentId = 1) => store.dispatch(themes.equipTheme({ category, id, studentId })),
  };
}

for (const [category, resource, asset, key, listKey] of [
  [char, 'characters', 6, 'equippedCharacterId', 'allCharacters'],
  [bg, 'backgrounds', 2, 'equippedBackgroundId', 'allBackgrounds'],
]) {
  test(category + ' 서버 번호로 장착하고 그림 번호로 표시한다', async () => {
    const { list, equip, state, writes } = setup();
    await list(category);
    await equip(category, 100 + asset).unwrap();
    assert.deepEqual(writes, [[`/themes/${resource}/${100 + asset}/equip`, null, { params: { studentId: 1 } }]]);
    assert.equal(state()[key], asset);
    assert.deepEqual(state()[listKey].filter(item => item.equipped).map(item => item.assetId), [asset]);
  });

  test(category + ' 거절된 선택은 장착 표시와 저장값을 바꾸지 않는다', async () => {
    const { list, equip, state } = setup();
    await list(category);
    await equip(category, asset + 100).unwrap();
    const before = state();
    const response = deferred();
    api.patch = () => response.promise;
    const next = equip(category, category === char ? 105 : 103);
    assert.ok(state().saving);
    assert.deepEqual(themes.savePreferences(state()), themes.savePreferences(before));
    response.fail(new Error('test'));
    await next;
    assert.equal(state()[key], before[key]);
    assert.deepEqual(state()[listKey], before[listKey]);
    assert.equal(state().saving, null);
    assert.ok(state().saveError);
  });
}

test('동시에 열린 두 탭의 조회 결과와 오류는 서로 덮지 않는다', async () => {
  const { list, state } = setup();
  const characters = deferred();
  const backgrounds = deferred();
  api.get = url => (url.endsWith('characters') ? characters : backgrounds).promise;
  const first = list(char);
  const second = list(bg);
  backgrounds.done({ data: catalog(bg) });
  await second;
  assert.equal(state().reads.BACKGROUND.status, 'ready');
  assert.equal(state().reads.CHARACTER.status, 'loading');
  characters.fail(new Error('test'));
  await first;
  assert.equal(state().reads.CHARACTER.status, 'error');
  assert.equal(state().allBackgrounds.length, 3);
  api.get = async () => ({ data: catalog(char) });
  await list(char).unwrap();
  assert.equal(state().reads.CHARACTER.status, 'ready');
});

test('동일 탭의 조회가 끝나기 전에는 중복 조회와 장착 요청을 보내지 않는다', async () => {
  const { list, equip, writes } = setup();
  const pending = deferred();
  api.get = () => pending.promise;
  const first = list(char);
  assert.ok((await list(char)).meta.condition);
  assert.ok((await equip(char, 106)).meta.condition);
  pending.done({ data: catalog(char) });
  await first;
  assert.equal(writes.length, 0);
});

test('연속 클릭과 탭 전환 중에도 저장은 한 번에 한 건만 보낸다', async () => {
  const { list, equip, state } = setup();
  await Promise.all([list(bg), list(char)]);
  const pending = deferred();
  let count = 0;
  api.patch = () => { count++; return pending.promise; };
  const first = equip(bg, 102);
  for (const id of [103, 102, 103, 102]) assert.ok((await equip(bg, id)).meta.condition);
  assert.ok((await equip(char, 106)).meta.condition);
  assert.ok((await list(bg)).meta.condition);
  assert.equal(count, 1);
  pending.done();
  await first;
  await equip(char, 106).unwrap();
  assert.equal(count, 2);
  assert.equal(state().equippedCharacterId, 6);
  assert.equal(state().equippedBackgroundId, 2);
});

test('잠금·장착 중·잘못된 번호·타 학생은 요청에서 제외한다', async () => {
  const { list, equip, writes } = setup();
  await list(char);
  for (const id of [107, 105, 99, 6, 102]) assert.ok((await equip(char, id)).meta.condition);
  assert.ok((await equip(char, 106, 2)).meta.condition);
  assert.ok((await list(char, 2)).meta.condition);
  assert.equal(writes.length, 0);
});

test('학생별 정보가 없는 배경 목록은 확인한 선택을 기억하되 사라진 항목은 지운다', async () => {
  const { list, equip, state } = setup();
  await list(bg);
  assert.equal(state().equippedBackgroundId, null);
  await equip(bg, 102).unwrap();
  await list(bg);
  assert.equal(state().equippedBackgroundId, 2);
  api.get = async () => ({ data: catalog(bg).filter(item => item.themeId !== 102) });
  await list(bg);
  assert.equal(state().equippedBackgroundId, null);
});

test('학생이 바뀐 후 도착한 이전 명단은 새 명단을 덮지 않는다', async () => {
  const { login, list, state } = setup();
  const pending = deferred();
  api.get = () => pending.promise;
  const old = list(char);
  login(2);
  api.get = async () => ({ data: [] });
  await list(char, 2);
  pending.done({ data: catalog(char) });
  await old;
  assert.equal(state().studentId, 2);
  assert.deepEqual(state().allCharacters, []);
  assert.equal(state().reads.CHARACTER.status, 'ready');
});

for (const success of [true, false]) {
  test('A → B → A 재로그인 뒤 늦은 저장 ' + (success ? '성공' : '실패') + ' 무시', async () => {
    const { login, list, equip, state } = setup();
    await list(char);
    const pending = deferred();
    api.patch = () => pending.promise;
    const old = equip(char, 106);
    login(2);
    assert.equal(state().equippedCharacterId, null);
    login(1);
    await list(char);
    if (success) pending.done();
    else pending.fail(new Error('test'));
    await old;
    assert.equal(state().equippedCharacterId, 5);
    assert.equal(state().saveError, null);
  });
}

test('구버전 저장값은 이전 사용자의 명단이나 로딩 상태를 되살리지 않는다', () => {
  const state = themes.restorePreferences({ allCharacters: catalog(char), loading: true, equippedCharacterId: 6 });
  assert.equal(state.equippedCharacterId, null);
  assert.equal(state.remembered, null);
  assert.deepEqual(state.allCharacters, []);
  assert.equal(state.reads.CHARACTER.status, 'idle');
});

test('실제 저장 변환을 거쳐도 확인한 학생의 선택만 복원한다', async () => {
  const storage = new Map();
  const deps = {
    './slices/authSlice': auth, './slices/themeSlice': themes,
    '@react-native-async-storage/async-storage': {
      getItem: async key => storage.get(key) ?? null,
      setItem: async (key, value) => storage.set(key, value),
    },
  };
  for (const name of ['member', 'signup', 'time', 'class', 'schedule', 'statistics', 'lesson']) {
    deps['./slices/' + name + 'Slice'] = () => null;
  }
  const boot = async () => {
    const { store, persistor } = moduleFrom('stores.ts', deps);
    if (!persistor.getState().bootstrapped) await new Promise(resolve => {
      const stop = persistor.subscribe(() => {
        if (persistor.getState().bootstrapped) { stop(); resolve(); }
      });
    });
    return { store, persistor };
  };
  const enter = (store, studentId) => store.dispatch(auth.loginStudent.fulfilled({ data: { studentId } }));
  const first = await boot();
  enter(first.store, 1);
  api.get = async () => ({ data: catalog(bg) });
  api.patch = async () => {};
  await first.store.dispatch(themes.fetchThemes({ category: bg, studentId: 1 })).unwrap();
  await first.store.dispatch(themes.equipTheme({ category: bg, studentId: 1, id: 102 })).unwrap();
  await first.persistor.flush();
  first.persistor.pause();
  const disk = JSON.parse(JSON.parse(storage.get('persist:root')).theme);
  assert.deepEqual(disk, { studentId: 1, character: null, background: 2, backgroundThemeId: 102 });
  const second = await boot();
  assert.equal(second.store.getState().theme.equippedBackgroundId, null);
  enter(second.store, 1);
  assert.equal(second.store.getState().theme.equippedBackgroundId, 2);
  enter(second.store, 2);
  assert.equal(second.store.getState().theme.equippedBackgroundId, null);
  second.store.dispatch(auth.clearAuth());
  assert.equal(second.store.getState().theme.studentId, null);
  await second.persistor.flush();
  second.persistor.pause();
  assert.equal(JSON.parse(storage.get('persist:root')).theme, 'null');
});

test('빈 목록과 해석 불가능한 응답을 구분하고 잘못된 이미지 종류를 막는다', async () => {
  const { list, state } = setup();
  for (const data of [null, {}, [{ ...catalog(bg)[0], assetUrl: '6' }], [{ id: 2, name: 'x' }]]) {
    api.get = async () => ({ data });
    await list(bg);
    assert.equal(state().reads.BACKGROUND.status, 'error');
  }
  api.get = async () => ({ data: [] });
  await list(bg);
  assert.equal(state().reads.BACKGROUND.status, 'ready');
  assert.deepEqual(state().allBackgrounds, []);
});
