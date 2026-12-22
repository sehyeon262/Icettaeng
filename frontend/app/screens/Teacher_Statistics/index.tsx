import { StyleSheet, Text, View, ActivityIndicator } from 'react-native'
import { useState, useEffect } from 'react'
import { useLocalSearchParams, router } from 'expo-router'
import { useDispatch, useSelector } from 'react-redux'

import { AppDispatch, RootState } from 'app/store/stores'
import {
  clearStatistics,
  fetchDailyStatistics,
  fetchWeeklyStatistics,
  fetchMonthlyStatistics,
  fetchSubjectStatistics
} from 'app/store/slices/statisticsSlice'
import { getStudentDetail, type StudentDetail } from '../../services/studentService'

import LeftSidebar from '../../components/Menu/LeftSidebar'
import StatisticsHeader from '../../components/Menu/StatisticsHeader'
import StatisticsTabs, { ViewType } from 'app/components/Menu/StatisticsTabs'
import StatisticsFilter from 'app/components/Menu/StatisticsFilter'
import StatisticsSummary from 'app/components/Menu/StatisticsSummary'
import StatisticsBorder from 'app/components/Menu/StatisticsBorder'
import DailyStatistics from './DailyStatistics'
import MonthlyStatistics from './MonthlyStatistics'
import WeeklyStatistics from './WeeklyStatistics'
import WeeklyCalendar from './WeeklyCalendar'
import ExpModal from './ExpModal'
import SubjectStatistics from './SubjectStatistics'
import DropdownCalendarModal from './DropdownCalendarModal'

type StatisticsView = ViewType | 'daily'

interface StudentStatisticsProps {
  classId: number
  studentId: number
  hideSidebar: boolean
}

const parseRouteId = (value: string | undefined) => {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

const TeacherStatisticsScreen = () => {
  const params = useLocalSearchParams<{
    studentId?: string
    classId?: string
    hideSidebar?: string
  }>()

  const classId = parseRouteId(params.classId)
  const studentId = parseRouteId(params.studentId)
  if (classId === null || studentId === null) {
    return (
      <View style={styles.center}>
        <Text>학급과 학생을 다시 선택해 주세요.</Text>
      </View>
    )
  }

  // 학생이 바뀌면 이전 이름과 경험치 창을 함께 비우고 새로 조회한다.
  return (
    <StudentStatistics
      key={`${classId}:${studentId}`}
      classId={classId}
      studentId={studentId}
      hideSidebar={params.hideSidebar === 'true'}
    />
  )
}

const StudentStatistics = ({ classId, studentId, hideSidebar }: StudentStatisticsProps) => {
  const dispatch = useDispatch<AppDispatch>()
  const [student, setStudent] = useState<StudentDetail | null>(null)
  const [studentError, setStudentError] = useState<string | null>(null)

  const { daily, weekly, monthly, subjects } =
    useSelector((state: RootState) => state.statistics)


  const [view, setView] = useState<StatisticsView>('monthly')
  const [year, setYear] = useState(new Date().getFullYear())
  const [month, setMonth] = useState(new Date().getMonth() + 1)

  const [selectedDate, setSelectedDate] = useState<string>('')
  const [selectedWeek, setSelectedWeek] = useState<{ start: Date; end: Date } | null>(null)

  const [calendarVisible, setCalendarVisible] = useState(false)
  const [calendarModalVisible, setCalendarModalVisible] = useState(false)
  const [isExpModalVisible, setExpModalVisible] = useState(false)


  /** 학생 상세 조회. 경험치와 지급 기록은 경험치 창에서 조회한다. */
  useEffect(() => {
    let active = true
    dispatch(clearStatistics())
    getStudentDetail(classId, studentId)
      .then((data) => {
        if (!active) return
        if (
          data?.studentId !== studentId ||
          typeof data.name !== 'string' ||
          !data.name.trim() ||
          !Number.isSafeInteger(data.studentNumber)
        ) {
          setStudentError('선택한 학생과 일치하는 정보를 확인할 수 없습니다.')
          return
        }
        setStudent(data)
      })
      .catch(() => {
        if (active) setStudentError('학생 정보를 불러오지 못했습니다.')
      })
    return () => {
      active = false
    }
  }, [classId, studentId, dispatch])


  /** 통계 API */
  const formatYYYYMM = (y: number, m: number) =>
    `${y}-${String(m).padStart(2, '0')}`

  const formatYYYYMMDD = (date: Date) =>
    `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
      date.getDate()
    ).padStart(2, '0')}`

  const getWeekFromDate = (date: Date) => {
    const day = date.getDay()
    const mondayOffset = day === 0 ? -6 : 1 - day
    const start = new Date(date)
    start.setDate(date.getDate() + mondayOffset)
    const end = new Date(start)
    end.setDate(start.getDate() + 4)
    return { start, end }
  }


  /** 월간 */
  useEffect(() => {
    const task = dispatch(
      fetchMonthlyStatistics({
        groupId: classId,
        studentId,
        month: formatYYYYMM(year, month),
      })
    )
    return () => task.abort()
  }, [year, month, studentId, classId, dispatch])

  /** 주간 */
  useEffect(() => {
    if (view === 'weekly' && !selectedWeek) {
      setSelectedWeek(getWeekFromDate(new Date()))
    }
    if (view === 'weekly' && selectedWeek) {
      const task = dispatch(
        fetchWeeklyStatistics({
          groupId: classId,
          studentId,
          startDate: formatYYYYMMDD(selectedWeek.start),
        })
      )
      return () => task.abort()
    }
  }, [view, selectedWeek, studentId, classId, dispatch])

  /** 일간 */
  useEffect(() => {
    if (view === 'daily' && selectedDate) {
      const task = dispatch(
        fetchDailyStatistics({
          groupId: classId,
          studentId,
          date: selectedDate,
        })
      )
      return () => task.abort()
    }
  }, [view, selectedDate, studentId, classId, dispatch])

  /** 과목별 */
  useEffect(() => {
    if (view === 'subject') {
      const task = dispatch(
        fetchSubjectStatistics({
          groupId: classId,
          studentId,
          month: formatYYYYMM(year, month),
        })
      )
      return () => task.abort()
    }
  }, [view, year, month, studentId, classId, dispatch])

  if (!student) {
    return (
      <View style={styles.center}>
        {studentError ? <Text>{studentError}</Text> : <ActivityIndicator size="large" />}
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {!hideSidebar && <LeftSidebar />}

      <View style={styles.content}>
        <StatisticsHeader
          name={student.name}
          number={student.studentNumber}
          onBack={() => (view === 'daily' ? setView('monthly') : router.back())}
        />

        <StatisticsTabs
          value={view === 'daily' ? 'monthly' : view}
          onChange={setView}
        />

        <StatisticsBorder>
          {view === 'monthly' && (
            <View style={styles.monthlyLayout}>
              <StatisticsFilter
                year={year}
                month={month}
                onPressYear={() => setCalendarModalVisible(true)}
                onPressMonth={() => setCalendarModalVisible(true)}
                onPressExp={() => setExpModalVisible(true)}
              />
              <MonthlyStatistics
                year={year}
                month={month}
                data={monthly}
                onSelectDate={(date) => {
                  setSelectedDate(date.replace(/-/g, ''))
                  setView('daily')
                }}
              />
              <StatisticsSummary
                left={{ label: '월간 평균', value: `${calculateAvg(monthly)}%` }}
                right={{ label: '데이터 수', value: `${monthly.length}일` }}
              />
            </View>
          )}

          {view === 'daily' && (
            <DailyStatistics
              date={selectedDate}
              data={daily}
              onBack={() => setView('monthly')}
            />
          )}

          {view === 'weekly' && (
            <WeeklyStatistics
              weekRange={selectedWeek}
              data={weekly}
              onPressCalendar={() => setCalendarVisible(true)}
            />
          )}

          {view === 'subject' && <SubjectStatistics data={subjects} />}
        </StatisticsBorder>

        <ExpModal
          visible={isExpModalVisible}
          onClose={() => setExpModalVisible(false)}
          studentName={student.name}
          studentId={student.studentId}
          classId={classId}
        />

        <WeeklyCalendar
          visible={calendarVisible}
          onClose={() => setCalendarVisible(false)}
          onSelectDate={(date) => {
            setSelectedWeek(getWeekFromDate(date))
            setCalendarVisible(false)
          }}
        />

        <DropdownCalendarModal
          visible={calendarModalVisible}
          initialYear={year}
          initialMonth={month}
          onClose={() => setCalendarModalVisible(false)}
          onConfirm={(y, m) => {
            console.log('📅 선택된 연/월:', y, m)
            setYear(y)
            setMonth(m)
            setCalendarModalVisible(false)
          }}
        />
      </View>
    </View>
  )
}

const calculateAvg = (data: any[]) =>
  data.length === 0
    ? 0
    : (
      data.reduce((sum, d) => sum + (d.averageFocusRate || 0), 0) /
      data.length
    ).toFixed(1)

export default TeacherStatisticsScreen

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', backgroundColor: '#F3EED4' },
  content: { flex: 1, padding: 16 },
  monthlyLayout: { flex: 1, justifyContent: 'space-between', minHeight: 0 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
})
