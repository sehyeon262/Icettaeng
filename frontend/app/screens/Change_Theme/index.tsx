import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ImageBackground,
  ScrollView,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import ClassProgressBar from '../../components/ClassProgressBar';
import { RootState, AppDispatch } from '../../store/stores';
import {
  fetchThemes,
  equipTheme,
} from '../../store/slices/themeSlice';
import type { ThemeItem } from '../../store/slices/themeSlice';
import itemData from '../../../assets/themes/itemData';

const background = require('../../../assets/theme_background.png');

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PANEL_MARGIN = 30;
const GAP = 12;
const VISIBLE_ITEMS = 4;

const CONTAINER_INNER_WIDTH = SCREEN_WIDTH - PANEL_MARGIN * 2 - 100;
const CARD_WIDTH = Math.floor(
  (CONTAINER_INNER_WIDTH - GAP * (VISIBLE_ITEMS - 1)) / VISIBLE_ITEMS
);
const PAGE_WIDTH = CARD_WIDTH + GAP;

type TabType = 'character' | 'theme';

export default function ReusableGridScreen() {
  const studentId = useSelector((state: RootState) => state.auth.studentData?.studentId);
  if (!studentId) {
    return (
      <ImageBackground source={background} style={styles.container}>
        <Text style={styles.loadingText}>학생 정보를 확인할 수 없습니다. 다시 로그인해 주세요.</Text>
      </ImageBackground>
    );
  }
  return <ThemePicker key={studentId} studentId={studentId} />;
}

function ThemePicker({ studentId }: { studentId: number }) {
  const dispatch = useDispatch<AppDispatch>();
  const theme = useSelector((state: RootState) => state.theme);
  const [activeTab, setActiveTab] = useState<TabType>('character');
  const category = activeTab === 'character' ? 'CHARACTER' : 'BACKGROUND';
  const own = studentId === theme.studentId;
  const status = own ? theme.reads[category].status : 'idle';
  const currentItems = activeTab === 'character' ? theme.allCharacters : theme.allBackgrounds;
  const saving = own ? theme.saving : null;
  const previewBackgroundId = activeTab === 'theme' && saving?.category === 'BACKGROUND'
    ? saving.assetId : null;

  useEffect(() => {
    dispatch(fetchThemes({ category, studentId }));
  }, [category, dispatch, studentId]);

  const [showLockModal, setShowLockModal] = useState(false);
  const [selectedLockedName, setSelectedLockedName] = useState('');
  const [popupPosition, setPopupPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const scrollRefs = {
    character: useRef<ScrollView>(null),
    theme: useRef<ScrollView>(null),
  };
  const itemRefs = useRef<(View | null)[]>([]);
  const lockModalTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popupVersion = useRef(0);

  const [offsets, setOffsets] = useState<Record<TabType, number>>({
    character: 0,
    theme: 0,
  });

  useEffect(() => {
    return () => {
      popupVersion.current = -1;
      if (lockModalTimeoutRef.current) clearTimeout(lockModalTimeoutRef.current);
    };
  }, []);

  // key가 바뀌면 ScrollView가 다시 생성된다. 목록과 양쪽 화살표가 같은 위치를 읽는다.
  const maxOffset = Math.max(0, (currentItems.length - VISIBLE_ITEMS) * PAGE_WIDTH);
  const offset = Math.min(offsets[activeTab], maxOffset);
  const handleScrollEnd = (tab: TabType) => (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    const next = Math.max(0, Math.min(x, maxOffset));
    setOffsets(prev => ({ ...prev, [tab]: next }));
  };

  const moveScroll = (tab: TabType, direction: 'left' | 'right') => {
    const target = offset + (direction === 'left' ? -PAGE_WIDTH : PAGE_WIDTH);
    const next = Math.max(0, Math.min(target, maxOffset));
    scrollRefs[tab].current?.scrollTo({ x: next, animated: true });
    setOffsets(prev => ({ ...prev, [tab]: next }));
  };

  const getImageSource = (item: ThemeItem, isSelected: boolean, isLocked: boolean) => {
    const localItem = itemData[item.assetId];
    if (!localItem) return null;
    return !isLocked && item.category === 'CHARACTER' && isSelected
      ? localItem.imageActive : localItem.imageInactive;
  };

  const hideLockModal = () => {
    popupVersion.current++;
    if (lockModalTimeoutRef.current) {
      clearTimeout(lockModalTimeoutRef.current);
      lockModalTimeoutRef.current = null;
    }
    setShowLockModal(false);
  };

  const handleLockedClick = (name: string, index: number) => {
    hideLockModal();
    const click = popupVersion.current;
    itemRefs.current[index]?.measure((x, y, width, height, pageX, pageY) => {
      if (popupVersion.current !== click) return;

      // pageX, pageY: 화면 기준 절대 좌표
      setPopupPosition({ x: pageX + width / 2, y: pageY });
      setSelectedLockedName(name);
      setShowLockModal(true);

      lockModalTimeoutRef.current = setTimeout(() => {
        if (popupVersion.current === click) setShowLockModal(false);
      }, 4000);
    });
  };

  const handleSelect = (item: ThemeItem) => {
    hideLockModal();
    dispatch(equipTheme({ id: item.id, category: item.category, studentId }));
  };

  const previewItem = own && theme.equippedCharacterId ? itemData[theme.equippedCharacterId] : null;
  const isLeftDisabled = offset <= 0;
  const isRightDisabled = offset >= maxOffset - 1;

  return (
    <ImageBackground source={background} style={styles.container}>
      <View style={styles.toggleWrapper}>
        <Pressable
          onPress={() => { setActiveTab('character'); hideLockModal(); }}
          style={[styles.topBtn, activeTab !== 'character' && styles.topBtnInactive]}
        >
          <Text style={styles.topBtnText}>캐릭터</Text>
        </Pressable>

        <Pressable
          onPress={() => { setActiveTab('theme'); hideLockModal(); }}
          style={[styles.topBtn, activeTab !== 'theme' && styles.topBtnInactive]}
        >
          <Text style={styles.topBtnText}>테마</Text>
        </Pressable>
      </View>

      <View style={styles.panel}>
        <View style={styles.headerBox}>
          <Text style={styles.headerTitle}>
            {activeTab === 'theme' ? '테마 선택' : '캐릭터 선택'}
          </Text>
        </View>

        {saving && (
          <Text style={styles.notice} accessibilityLiveRegion="polite">
            {saving.category === 'CHARACTER' ? '캐릭터' : '배경'} 저장 중…
          </Text>
        )}
        {own && theme.saveError && <Text style={styles.notice} accessibilityRole="alert">{theme.saveError}</Text>}
        {status === 'idle' || status === 'loading' ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#C9A227" />
            <Text style={styles.loadingText}>목록을 불러오는 중입니다.</Text>
          </View>
        ) : status === 'error' || currentItems.length === 0 ? (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>
              {status === 'error' ? '목록을 불러오지 못했습니다.' : '표시할 항목이 없습니다.'}
            </Text>
            <Pressable style={styles.topBtn} onPress={() => dispatch(fetchThemes({ studentId, category }))}>
              <Text style={styles.topBtnText}>다시 조회</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.carouselWrapper}>
            {activeTab === 'character' && (
              <Pressable
                style={[styles.arrowBtn, isLeftDisabled && styles.arrowBtnDisabled]}
                onPress={() => { if (!isLeftDisabled) { moveScroll(activeTab, 'left'); hideLockModal(); } }}
                disabled={isLeftDisabled}
              >
                <Text style={[styles.arrowText, isLeftDisabled && styles.arrowTextDisabled]}>◀</Text>
              </Pressable>
            )}

            <View style={styles.scrollViewContainer}>
              <ScrollView
                key={activeTab}
                horizontal
                ref={scrollRefs[activeTab]}
                showsHorizontalScrollIndicator={false}
                snapToInterval={PAGE_WIDTH}
                decelerationRate="fast"
                contentContainerStyle={styles.scrollContent}
                contentOffset={{ x: offset, y: 0 }}
                onMomentumScrollEnd={handleScrollEnd(activeTab)}
                onScrollEndDrag={handleScrollEnd(activeTab)}
              >
                {currentItems.map((item, index) => {
                  const isSelected = item.equipped;
                  const isLocked = !item.unlocked;

                  return (
                    <Pressable
                      key={`${item.category}-${item.id}`}
                      disabled={!!saving}
                      accessibilityState={{ selected: isSelected, disabled: !!saving }}
                      ref={(el) => { itemRefs.current[index] = el; }}
                      onPress={() => isLocked ? handleLockedClick(item.name, index) : handleSelect(item)}
                      style={[styles.card, isSelected && styles.selectedCard]}
                    >
                      <View style={styles.imageWrapper}>
                        <Image
                          source={getImageSource(item, isSelected, isLocked)}
                          style={[
                            item.category === 'CHARACTER' ? styles.charImage : styles.bgFullImage,
                            isLocked && styles.silhouetteImage,
                          ]}
                          resizeMode={item.category === 'BACKGROUND' ? 'cover' : 'contain'}
                        />
                        {isLocked && (
                          <View style={styles.lockOverlay}>
                            <Text style={styles.lockText}>🔒</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.cardText, isSelected && styles.selectedText]}>
                        {item.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {activeTab === 'character' && (
              <Pressable
                style={[styles.arrowBtn, isRightDisabled && styles.arrowBtnDisabled]}
                onPress={() => { if (!isRightDisabled) { moveScroll(activeTab, 'right'); hideLockModal(); } }}
                disabled={isRightDisabled}
              >
                <Text style={[styles.arrowText, isRightDisabled && styles.arrowTextDisabled]}>▶</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View style={styles.previewArea}>
        {activeTab === 'character' && previewItem && (
          <Image
            source={previewItem.imageActive}
            style={styles.previewImage}
            resizeMode="contain"
          />
        )}
        {own && <ClassProgressBar
          targetMinutes={1}
          showSubImages={false}
          previewBackgroundId={previewBackgroundId}
        />}
      </View>

      {showLockModal && (
        <View style={styles.popupContainer} pointerEvents="box-none">
          <View style={[
            styles.speechBubble,
            {
              position: 'absolute',
              left: popupPosition.x,
              top: popupPosition.y,
              transform: [{ translateX: '-50%' }, { translateY: '-100%' }],
            }
          ]}>
            <Text style={styles.popupText}>
              ✨ <Text style={{fontWeight: '900'}}>{selectedLockedName}</Text>✨{'\n'}
              친구를 만나려면 경험치를 더 모아보세요!
            </Text>
            <View style={styles.arrowBorder} />
            <View style={styles.arrowInner} />
          </View>
        </View>
      )}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  notice: { paddingHorizontal: 20, paddingBottom: 8, color: '#73371D', textAlign: 'center' },

  loadingContainer: {
    minHeight: 155,
    gap: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },

  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: '#3c2c19',
  },

  toggleWrapper: {
    position: 'absolute',
    top: 40,
    left: 40,
    flexDirection: 'row',
    gap: 12,
    zIndex: 10,
  },

  topBtn: {
    backgroundColor: '#E6DCC7',
    paddingHorizontal: 32,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#D6C29A',
    minWidth: 100,
    alignItems: 'center',
  },

  topBtnInactive: { backgroundColor: '#FFFFFF' },
  topBtnText: { fontWeight: '600', fontSize: 14 },

  panel: {
    marginTop: 100,
    marginHorizontal: PANEL_MARGIN,
    paddingBottom: 24,
    backgroundColor: '#FFFBF2',
    borderRadius: 26,
    borderWidth: 3,
    borderColor: '#D6C29A',
    overflow: 'hidden',
  },

  headerBox: {
    height: 60,
    backgroundColor: '#E8DCC3',
    justifyContent: 'center',
    alignItems: 'center',
  },

  headerTitle: { fontSize: 18, fontWeight: '700' },

  carouselWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 25,
  },

  scrollViewContainer: {
    width: CARD_WIDTH * VISIBLE_ITEMS + GAP * (VISIBLE_ITEMS - 1),
    overflow: 'hidden',
  },

  scrollContent: { paddingVertical: 6 },

  arrowBtn: { width: 45, alignItems: 'center' },
  arrowText: {
    fontSize: 24,
    color: '#D6C29A',
    fontWeight: 'bold',
  },

  arrowBtnDisabled: {
    opacity: 0.3,
  },
  arrowTextDisabled: {
    color: '#BDBDBD',
  },

  card: {
    width: CARD_WIDTH,
    height: CARD_WIDTH + 45,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#DDD',
    marginRight: GAP,
    overflow: 'hidden',
  },

  selectedCard: {
    borderWidth: 4,
    borderColor: '#FFD86B',
  },

  imageWrapper: {
    width: '100%',
    height: '75%',
    justifyContent: 'center',
    alignItems: 'center',
  },

  charImage: { width: '80%', height: '80%' },
  bgFullImage: { width: '100%', height: '100%' },

  silhouetteImage: {
    tintColor: '#BDBDBD',
    opacity: 0.9,
  },

  cardText: {
    marginTop: 6,
    fontSize: 30,
    fontWeight: '700',
    color: '#3c2c19',
    textAlign: 'center',
  },

  selectedText: { color: '#C9A227' },

  lockOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
  },

  lockText: { fontSize: 28 },

  previewArea: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 40,
  },

  previewImage: {
    width: 130,
    height: 130,
    marginBottom: 12,
  },

  popupContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
  },

  speechBubble: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFD86B',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 8,
  },

  popupText: {
    fontSize: 18,
    color: '#5A4025',
    textAlign: 'center',
    lineHeight: 26,
    fontWeight: '600',
  },

  arrowBorder: {
    position: 'absolute',
    bottom: -18,
    width: 0,
    height: 0,
    borderLeftWidth: 15,
    borderRightWidth: 15,
    borderTopWidth: 18,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFD86B',
  },

  arrowInner: {
    position: 'absolute',
    bottom: -13,
    width: 0,
    height: 0,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderTopWidth: 15,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
  },
});
