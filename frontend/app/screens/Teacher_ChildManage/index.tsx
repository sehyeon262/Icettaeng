import { StyleSheet, View } from 'react-native'
import LeftSidebar from 'app/components/Menu/LeftSidebar'
import StudentGrid from './StudentGrid'
import BackButton from 'app/components/Menu/BackButton'

const TeacherChildManage = () => {
  return (
    <View style={styles.container}>
      <LeftSidebar />
      <BackButton />
      <StudentGrid />
    </View>
  )
}

export default TeacherChildManage

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "#F3EED4"
  },
})
