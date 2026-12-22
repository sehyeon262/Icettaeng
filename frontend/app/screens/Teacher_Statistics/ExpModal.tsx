import React, { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
} from "react-native";
import { Star } from "lucide-react-native";
import {
  giveStudentXp, getStudentXp, getStudentLogs,
  type StudentLogResponse, type StudentXpResponse,
} from "../../services/studentService";
import { describeLog, grantError, logDate } from "./xpModel";

interface ExpModalProps {
  visible: boolean;
  onClose: () => void;
  studentName: string;
  studentId: number;
  classId: number;
}

type Phase = "loading" | "loadError" | "ready" | "granting" | "refreshing" | "historyError" | "unknown";

export default function ExpModal({ visible, ...props }: ExpModalProps) {
  if (!visible) return null;
  // Closing or changing the student discards the form and all pending view state.
  return <XpPanel key={`${props.classId}:${props.studentId}`} {...props} />;
}

function XpPanel({ onClose, studentName, studentId, classId }: Omit<ExpModalProps, "visible">) {
  const [amount, setAmount] = useState("");
  const [inputReason, setInputReason] = useState("");
  const [xp, setXp] = useState<StudentXpResponse | null>(null);
  const [history, setHistory] = useState<StudentLogResponse[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    Promise.all([getStudentXp(classId, studentId), getStudentLogs(classId, studentId)])
      .then(([data, logs]) => {
        if (!active) return;
        setXp(data);
        setHistory(logs);
        setPhase("ready");
      })
      .catch(() => {
        if (active) setPhase("loadError");
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [classId, studentId, reload]);

  // A history failure after a successful PATCH must never repeat the grant.
  const refreshHistory = async () => {
    setPhase("refreshing");
    try {
      const logs = await getStudentLogs(classId, studentId);
      if (!mounted.current) return;
      setHistory(logs);
      setPhase("ready");
    } catch {
      if (mounted.current) setPhase("historyError");
    }
  };

  const handleGiveXp = async () => {
    if (!xp || phase !== "ready" || pending.current) return;
    const error = grantError(amount, inputReason, xp.currentXp);
    if (error) {
      setNotice(error);
      return;
    }

    // React may not have rendered the disabled button before the next press.
    pending.current = true;
    setPhase("granting");
    setNotice("");
    try {
      const result = await giveStudentXp(classId, studentId, Number(amount), inputReason.trim());
      if (!mounted.current) return;
      setXp(result);
      setAmount("");
      setInputReason("");
      setNotice("지급 완료");
      await refreshHistory();
    } catch (error) {
      if (!mounted.current) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status && [400, 401, 403, 404, 422].includes(status)) {
        setNotice("경험치 지급이 거절되었습니다.");
        setPhase("ready");
      } else {
        // A missing response cannot tell us whether the server committed.
        setXp(null);
        setHistory([]);
        setAmount("");
        setInputReason("");
        setNotice("지급 결과를 확인하지 못했습니다. 기록을 먼저 확인해 주세요.");
        setPhase("unknown");
      }
    } finally {
      pending.current = false;
    }
  };

  const canGrant = phase === "ready";
  const close = () => {
    if (!pending.current) onClose();
  };
  const readAgain = () => {
    if (phase === "historyError") {
      void refreshHistory();
    } else {
      setPhase("loading");
      setReload((value) => value + 1);
    }
  };

  return (
    <Modal animationType="fade" transparent visible onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>경험치 관리</Text>
            <Star size={16} color="#FFF" fill="#FFF" />
          </View>

          <View style={styles.contentBody}>
            <View style={styles.leftPanel}>
              <View style={styles.studentBadge}>
                <Text style={styles.studentText}>
                  학생 : {studentName}{xp ? ` | Lv.${xp.currentLevel}` : ""}
                </Text>
              </View>
              <View style={styles.formBox}>
                <Text style={styles.formLabel}>관리자 작업: 경험치 부여</Text>
                <View style={styles.inputRow}>
                  <Text style={styles.inputLabel}>경험치 :</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="경험치를 입력하세요"
                      value={amount}
                      editable={canGrant}
                      onChangeText={setAmount}
                      keyboardType="numeric"
                    />
                  </View>
                </View>
                <View style={styles.inputRow}>
                  <Text style={styles.inputLabel}>이유 :</Text>
                  <View style={styles.inputWrapper}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="사유를 입력하세요"
                      value={inputReason}
                      editable={canGrant}
                      onChangeText={setInputReason}
                    />
                  </View>
                </View>
                <View style={styles.formActions}>
                  <TouchableOpacity
                    style={[styles.grantButton, !canGrant && styles.disabled]}
                    accessibilityRole="button"
                    disabled={!canGrant}
                    onPress={handleGiveXp}
                  >
                    <Text style={styles.grantButtonText}>
                      {phase === "granting" ? "지급 중…" : "경험치 부여"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.rightPanel}>
              <View style={styles.total}>
                <Star size={18} color="#526D40" fill="#526D40" />
                <Text style={styles.studentText}>
                  {xp ? `${xp.currentXp} 경험치` : phase === "loading" ? "경험치 확인 중" : "경험치 확인 필요"}
                </Text>
              </View>
              <View style={styles.historyContainer}>
                <Text style={styles.historyTitle}>경험치 기록</Text>
                <ScrollView>
                  {phase === "loading" && <Text>경험치와 기록을 불러오는 중입니다.</Text>}
                  {phase === "loadError" && <Text>경험치와 기록을 불러오지 못했습니다.</Text>}
                  {phase === "refreshing" && <Text>지급 기록을 확인하고 있습니다.</Text>}
                  {phase === "historyError" && <Text>지급 기록을 불러오지 못했습니다.</Text>}
                  {["loadError", "historyError", "unknown"].includes(phase) && (
                    <TouchableOpacity accessibilityRole="button" onPress={readAgain}>
                      <Text style={styles.retry}>
                        {phase === "historyError" ? "기록 다시 조회" : "상태 다시 조회"}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {canGrant && history.length === 0 && <Text>기록이 없습니다.</Text>}
                  {canGrant && history.map((item) => (
                    <View key={item.logId} style={styles.historyItem}>
                      <Text style={styles.historyDate}>{logDate(item)}</Text>
                      <Text style={styles.historyDesc}>{describeLog(item)}</Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>
            <TouchableOpacity
              style={[styles.footerButton, styles.cancelButton]}
              disabled={phase === "granting" || phase === "refreshing"}
              onPress={close}
            >
              <Text style={styles.footerButtonText}>닫기</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
  },

  modalContainer: {
    width: "85%",
    maxWidth: 700,
    backgroundColor: "#F7F3E6",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#D7C8B6",
    overflow: "hidden",
    elevation: 10,
  },

  header: {
    backgroundColor: "#8D7B68",
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },

  headerTitle: {
    color: "#FFF",
    fontSize: 20,
    fontWeight: "bold",
  },

  contentBody: {
    flexDirection: "row",
    padding: 20,
    gap: 15,
    height: 320,
  },

  leftPanel: {
    flex: 1,
    gap: 10,
  },

  studentBadge: {
    backgroundColor: "#EAE0D5",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 5,
  },

  studentText: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#3E2723",
  },

  formBox: {
    flex: 1,
    backgroundColor: "#FDFBF8",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    padding: 15,
    justifyContent: "center",
  },

  formLabel: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#5D4037",
    marginBottom: 15,
  },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },

  inputLabel: {
    width: 60,
    fontSize: 12,
    fontWeight: "600",
    color: "#3E2723",
  },

  inputWrapper: {
    flex: 1,
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    height: 40,
    paddingHorizontal: 8,
    justifyContent: "center",
  },

  textInput: {
    fontSize: 10,
    color: "#000",
  },

  formActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 10,
  },

  grantButton: {
    backgroundColor: "#7FA864",
    paddingVertical: 5,
    paddingHorizontal: 15,
    borderRadius: 8,
    marginBottom: 10,
  },

  grantButtonText: {
    color: "#FFF",
    fontWeight: "bold",
    fontSize: 13,
  },

  rightPanel: {
    flex: 1.2,
    gap: 10,
  },

  total: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#EAEFDF",
  },

  disabled: { opacity: 0.55 },
  notice: { flexShrink: 1, color: "#5D4037", fontWeight: "bold" },
  retry: { fontWeight: "bold", color: "#526D40", paddingVertical: 10 },

  historyContainer: {
    flex: 1,
    backgroundColor: "#FDFBF8",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E0E0E0",
    padding: 10,
    gap: 8,
  },

  historyTitle: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#5D4037",
  },

  historyItem: {
    paddingVertical: 8,
  },

  historyDate: {
    fontSize: 12,
    color: "#8D7B68",
    marginBottom: 2,
  },

  historyDesc: {
    fontSize: 13,
    color: "#3E2723",
    fontWeight: "500",
  },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    justifyContent: "center",
    padding: 15,
    borderTopWidth: 1,
    borderTopColor: "#D7C8B6",
  },

  footerButton: {
    paddingVertical: 10,
    paddingHorizontal: 30,
    borderRadius: 20,
    minWidth: 100,
    alignItems: "center",
  },

  cancelButton: {
    backgroundColor: "#9fa1a6",
  },

  footerButtonText: {
    color: "#FFF",
    fontWeight: "bold",
    fontSize: 15,
  },
});
