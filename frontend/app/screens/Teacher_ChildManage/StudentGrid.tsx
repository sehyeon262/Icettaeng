import {
  StyleSheet,
  View,
  Text,
  ActivityIndicator,
  FlatList,
} from 'react-native'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import StudentCard from './StudentCard'
import { getStudentsByClass } from '../../services/studentService'
import { RootState, AppDispatch } from '../../store/stores'
import { setStudents, clearStudents } from '../../store/slices/memberSlice'

const NUM_COLUMNS = 4

const StudentGrid = () => {
  const selectedClassId = useSelector(
    (state: RootState) => state.class.selectedClassId
  )
  const classId = selectedClassId !== null && Number.isSafeInteger(selectedClassId) && selectedClassId > 0
    ? selectedClassId
    : null

  // 반이 바뀐 첫 렌더부터 이전 명단을 새 반의 링크로 표시하지 않는다.
  return <ClassStudents key={classId ?? 'none'} classId={classId} />
}

const ClassStudents = ({ classId }: { classId: number | null }) => {
  const dispatch = useDispatch<AppDispatch>()
  const students = useSelector((state: RootState) => state.member.students)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    dispatch(clearStudents())
    if (classId === null) return

    let active = true
    getStudentsByClass(classId)
      .then((data) => {
        if (active) dispatch(setStudents(data))
      })
      .catch(() => {
        if (active) setError('학생 목록을 불러오지 못했습니다.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [classId, dispatch])

  if (classId === null) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.stateText}>좌측에 있는 반을 선택하세요</Text>
      </View>
    )
  }

  if (loading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color="#8D7B68" />
        <Text style={styles.stateText}>로딩중..</Text>
      </View>
    )
  }

  if (error) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.stateText}>{error}</Text>
      </View>
    )
  }

  return (
    <FlatList
      data={students}
      ListEmptyComponent={<Text style={styles.stateText}>등록된 학생이 없습니다.</Text>}
      numColumns={NUM_COLUMNS}
      keyExtractor={(item) => item.studentId.toString()}
      contentContainerStyle={styles.list}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => (
        <View style={styles.cardWrapper}>
          <StudentCard
            name={item.studentName}
            number={item.studentNumber}
            onPress={() => {
              router.push({
                pathname: '/Teacher_Statistics',
                params: {
                  name: item.studentName,
                  number: String(item.studentNumber),
                  studentId: String(item.studentId),
                  classId: String(classId),
                  hideSidebar: 'true',
                },
              })
            }}
          />
        </View>
      )}
    />
  )
}

export default StudentGrid

const styles = StyleSheet.create({
  list: {
    padding: 20,
  },
  row: {
    justifyContent: 'flex-start',
    marginBottom: 20,
  },
  cardWrapper: {
    flex: 1,
    maxWidth: '25%',
    paddingHorizontal: 10,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stateText: {
    marginTop: 10,
    fontSize: 16,
    color: '#8D7B68',
    fontFamily: 'Jua-Regular',
  },
})
