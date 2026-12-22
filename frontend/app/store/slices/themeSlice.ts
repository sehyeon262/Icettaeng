import { createAsyncThunk, createSlice, isAnyOf } from '@reduxjs/toolkit';
import api from '../../api/api';
import itemData from '../../../assets/themes/itemData';
import { clearAuth, joinStudent, loginStudent, loginTeacher, logoutUser, restoreAuth } from './authSlice';

export type ThemeCategory = 'CHARACTER' | 'BACKGROUND';

export interface ThemeItem {
  id: number; // 서버의 themeId
  name: string;
  category: ThemeCategory;
  unlocked: boolean;
  equipped: boolean;
  assetId: number; // 로컬 이미지 번호
}

type Target = { studentId: number; category: ThemeCategory };
type Load = { status: 'idle' | 'loading' | 'ready' | 'error'; requestId?: string };
type SavedTheme = {
  studentId: number;
  character: number | null;
  background: number | null;
  backgroundThemeId: number | null;
};

export interface ThemeState {
  studentId: number | null;
  allCharacters: ThemeItem[];
  allBackgrounds: ThemeItem[];
  // ClassProgressBar와 수업 화면에서 사용하는 값은 로컬 이미지 번호다.
  equippedCharacterId: number | null;
  equippedBackgroundId: number | null;
  backgroundThemeId: number | null;
  reads: Record<ThemeCategory, Load>;
  saving: { category: ThemeCategory; requestId: string; assetId: number } | null;
  saveError: string | null;
  remembered: SavedTheme | null;
}

const initialState: ThemeState = {
  studentId: null, allCharacters: [], allBackgrounds: [],
  equippedCharacterId: null, equippedBackgroundId: null, backgroundThemeId: null,
  reads: { CHARACTER: { status: 'idle' }, BACKGROUND: { status: 'idle' } },
  saving: null, saveError: null, remembered: null,
};

const positiveId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

// 요청 번호, 보유 목록, 처리 중 표시, 오류는 재시작 후 복원하지 않는다.
export function savePreferences(state: ThemeState): SavedTheme | null {
  if (!state.studentId) return state.remembered;
  return {
    studentId: state.studentId, character: state.equippedCharacterId,
    background: state.equippedBackgroundId, backgroundThemeId: state.backgroundThemeId,
  };
}

export function restorePreferences(saved: SavedTheme | null): ThemeState {
  if (!saved || !positiveId(saved.studentId)) return initialState;
  const hasBackground = positiveId(saved.backgroundThemeId) &&
    positiveId(saved.background) && itemData[saved.background]?.category === 'BACKGROUND';
  return {
    ...initialState,
    remembered: {
      studentId: saved.studentId,
      character: positiveId(saved.character) && itemData[saved.character]?.category === 'CHARACTER'
        ? saved.character : null,
      background: hasBackground ? saved.background : null,
      backgroundThemeId: hasBackground ? saved.backgroundThemeId : null,
    },
  };
}

function forStudent(state: ThemeState, studentId: number): ThemeState {
  if (!positiveId(studentId)) return initialState;
  const saved = savePreferences(state);
  if (saved?.studentId !== studentId) return { ...initialState, studentId };
  return {
    ...initialState, studentId, equippedCharacterId: saved.character,
    equippedBackgroundId: saved.background, backgroundThemeId: saved.backgroundThemeId,
  };
}

function toItems(data: unknown, category: ThemeCategory): ThemeItem[] {
  if (!Array.isArray(data)) throw new Error('테마 목록 형식 오류');
  const seen = new Set<number>();
  const items: ThemeItem[] = [];
  for (const row of data) {
    const id = row?.themeId;
    const assetId = Number(row?.assetUrl ?? id);
    if (!positiveId(id) || seen.has(id) || typeof row.name !== 'string' ||
        (row.category != null && row.category !== category) ||
        !positiveId(assetId) || itemData[assetId]?.category !== category) continue;
    seen.add(id);
    items.push({
      id, category, assetId, name: row.name,
      unlocked: (row.unlocked ?? row.isUnlocked ?? row.isOwned) === true,
      equipped: (row.equipped ?? row.isEquipped) === true,
    });
  }
  if (data.length && !items.length) throw new Error('표시 가능한 테마가 없습니다.');
  return items;
}

type Store = { theme: ThemeState; auth: { studentData: { studentId: number } | null } };
const listFor = (state: ThemeState, category: ThemeCategory) =>
  category === 'CHARACTER' ? state.allCharacters : state.allBackgrounds;

export const fetchThemes = createAsyncThunk<ThemeItem[], Target, { state: Store }>(
  'theme/fetchThemes',
  async ({ category, studentId }) => {
    const res = category === 'CHARACTER'
      ? await api.get('/themes/characters', { params: { studentId } })
      : await api.get('/themes/backgrounds');
    return toItems(res.data, category);
  },
  {
    condition: ({ studentId, category }, { getState }) => {
      const { auth, theme } = getState();
      return positiveId(studentId) && auth.studentData?.studentId === studentId &&
        (theme.studentId !== studentId || (theme.reads[category].status !== 'loading' &&
          theme.saving?.category !== category));
    },
  }
);

export const equipTheme = createAsyncThunk<void, Target & { id: number }, { state: Store }>(
  'theme/equipTheme',
  async ({ category, id, studentId }) => {
    const type = category === 'CHARACTER' ? 'characters' : 'backgrounds';
    await api.patch(`/themes/${type}/${id}/equip`, null, { params: { studentId } });
  },
  {
    // 버튼이 다시 그려지기 전에 들어온 입력도 같은 장착 요청과 겹치지 않게 한다.
    condition: ({ category, id, studentId }, { getState }) => {
      const { auth, theme } = getState();
      if (theme.studentId !== studentId || auth.studentData?.studentId !== studentId ||
          theme.saving || theme.reads[category].status !== 'ready') return false;
      const item = listFor(theme, category).find(entry => entry.id === id);
      return !!item?.unlocked && !item.equipped;
    },
  }
);

function selectItem(state: ThemeState, category: ThemeCategory, selected?: ThemeItem) {
  for (const item of listFor(state, category)) item.equipped = item.id === selected?.id;
  if (category === 'CHARACTER') {
    state.equippedCharacterId = selected?.assetId ?? null;
  } else {
    state.equippedBackgroundId = selected?.assetId ?? null;
    state.backgroundThemeId = selected?.id ?? null;
  }
}

const themeSlice = createSlice({
  name: 'theme',
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(fetchThemes.pending, (state, { meta }) => {
        const { category, studentId } = meta.arg;
        const next = state.studentId === studentId ? state : forStudent(state, studentId);
        return {
          ...next, reads: {
            ...next.reads, [category]: { status: 'loading', requestId: meta.requestId },
          },
        };
      })
      .addCase(fetchThemes.fulfilled, (state, { meta, payload }) => {
        const { category } = meta.arg;
        if (state.reads[category].requestId !== meta.requestId) return;
        state.reads[category] = { status: 'ready' };
        const items = payload.map(item => ({ ...item }));
        if (category === 'CHARACTER') state.allCharacters = items;
        else state.allBackgrounds = items;

        // 배경 GET은 공용 카탈로그라 학생별 장착 여부가 모두 false다.
        const selected = items.find(item => item.equipped) ??
          (category === 'BACKGROUND' ? items.find(item => item.id === state.backgroundThemeId) : undefined);
        selectItem(state, category, selected);
      })
      .addCase(fetchThemes.rejected, (state, { meta }) => {
        const { category } = meta.arg;
        if (state.reads[category].requestId !== meta.requestId) return;
        state.reads[category] = { status: 'error' };
      })
      .addCase(equipTheme.pending, (state, { meta }) => {
        const { category, id } = meta.arg;
        const item = listFor(state, category).find(entry => entry.id === id);
        if (!item) return;
        state.saving = { category, requestId: meta.requestId, assetId: item.assetId };
        state.saveError = null;
      })
      .addCase(equipTheme.fulfilled, (state, { meta }) => {
        if (state.saving?.requestId !== meta.requestId) return;
        const { category, id } = meta.arg;
        const selected = listFor(state, category).find(item => item.id === id);
        if (selected) selectItem(state, category, selected);
        state.saving = null;
      })
      .addCase(equipTheme.rejected, (state, { meta }) => {
        if (state.saving?.requestId !== meta.requestId) return;
        state.saving = null;
        const name = meta.arg.category === 'CHARACTER' ? '캐릭터' : '배경';
        state.saveError = name + ' 저장을 확인하지 못했습니다. 이전 표시를 유지합니다.';
      })
      .addMatcher(isAnyOf(loginStudent.fulfilled, joinStudent.fulfilled),
        (state, action) => forStudent(state, action.payload.data?.studentId))
      .addMatcher(isAnyOf(clearAuth, logoutUser.fulfilled, loginTeacher.fulfilled, restoreAuth),
        () => initialState);
  },
});

export default themeSlice.reducer;
