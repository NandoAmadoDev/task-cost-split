import { useCallback, useState } from "react";
import axios from "axios";

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";

import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Button } from "../../../components/ui/Button";
import { theme } from "../../../styles/theme";

import { expenseService } from "../../../services/expense.service";
import { participantService } from "../../../services/participant.service";
import { getToken } from "../../../utils/auth-storage";
import { setAuthToken } from "../../../services/api";

import {
  dateBRToISO,
  isValidDateBR,
  maskDateBR,
} from "../../../utils/date-br";

import {
  maskCurrencyBR,
  parseCurrencyBR,
} from "../../../utils/currency-br";

import type { Participant } from "../../../types/participant";

// ========================================
// 1. CATEGORIAS DE DESPESAS
// ========================================

const categories = [
  { value: "food", label: "Alimentação", icon: "restaurant-outline" },
  { value: "transport", label: "Transporte", icon: "car-outline" },
  { value: "accommodation", label: "Hospedagem", icon: "bed-outline" },
  { value: "entertainment", label: "Lazer", icon: "game-controller-outline" },
  { value: "other", label: "Outros", icon: "receipt-outline" },
] as const;

type Category = (typeof categories)[number]["value"];

// ========================================
// 2. DATA ATUAL EM FORMATO BRASILEIRO
// ========================================

function getTodayBR(): string {
  const now = new Date();

  const day = String(now.getDate()).padStart(2, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const year = now.getFullYear();

  return `${day}/${month}/${year}`;
}

// ========================================
// 4. TELA DE CADASTRO
// ========================================

export default function CreateExpense() {
  const router = useRouter();

  const { activityId } = useLocalSearchParams<{
    activityId: string;
  }>();

  // Dados do formulário
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] =
    useState<Category>("other");

  const [expenseDate, setExpenseDate] =
    useState(getTodayBR());

  const [paidByParticipantId, setPaidByParticipantId] =
    useState("");

  // Participantes da atividade
  const [participants, setParticipants] =
    useState<Participant[]>([]);

  // undefined/sem seleção: divisão igualitária entre todos.
  const [splitMode, setSplitMode] = useState<"all" | "custom">("all");
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);

  function toggleSplitParticipant(participantId: string) {
    setSelectedParticipantIds((current) =>
      current.includes(participantId)
        ? current.filter((id) => id !== participantId)
        : [...current, participantId]
    );
  }

  // Estados da tela
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  // ========================================
  // 5. VOLTAR PARA A ATIVIDADE
  // ========================================

  function goBack() {
    if (!activityId) {
      router.replace("/home");
      return;
    }

    router.replace({
      pathname: "/activity/[id]",
      params: { id: activityId },
    });
  }

  // ========================================
  // 6. CARREGAR PARTICIPANTES
  // ========================================

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadParticipants() {
        setLoading(true);
        setLoadError("");

        try {
          const token = await getToken();

          if (!active) return;

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          if (!activityId) {
            throw new Error("Atividade inválida.");
          }

          setAuthToken(token);

          const data = await participantService.getAll(
            activityId
          );

          if (!active) return;

          setParticipants(data);
          setSelectedParticipantIds((current) =>
            current.filter((participantId) =>
              data.some((p) => p.id === participantId)
            )
          );

          // Se houver apenas um participante,
          // ele será selecionado automaticamente.
          setPaidByParticipantId((previous) => {
            if (data.some((p) => p.id === previous)) {
              return previous;
            }

            return data.length === 1 ? data[0].id : "";
          });
        } catch {
          if (active) {
            setLoadError(
              "Não foi possível carregar os participantes."
            );
          }
        } finally {
          if (active) setLoading(false);
        }
      }

      loadParticipants();

      return () => {
        active = false;
      };
    }, [activityId, router])
  );

  // ========================================
  // 7. SALVAR DESPESA
  // ========================================

  async function handleSave() {
    if (saving) return;

    if (!activityId) {
      showError("Atividade não identificada.");
      return;
    }

    const normalizedDescription = description.trim();

    if (
      normalizedDescription.length < 2 ||
      normalizedDescription.length > 150
    ) {
      showError(
        "A descrição deve ter entre 2 e 150 caracteres."
      );
      return;
    }

    const parsedAmount = parseCurrencyBR(amount);

    if (parsedAmount === null) {
      showError(
        "Informe um valor válido. Exemplo: 180,50."
      );
      return;
    }

    if (!isValidDateBR(expenseDate)) {
      showError(
        "Informe uma data válida no formato DD/MM/AAAA."
      );
      return;
    }

    if (!paidByParticipantId) {
      showError("Selecione quem pagou a despesa.");
      return;
    }

    if (splitMode === "custom") {
      if (selectedParticipantIds.length === 0) {
        showError("Selecione pelo menos um participante para dividir a despesa.");
        return;
      }

      if (selectedParticipantIds.some(
        (selectedId) => !participants.some((p) => p.id === selectedId)
      )) {
        showError("A seleção contém participantes inválidos.");
        return;
      }
    }

    setSaving(true);

    try {
      const token = await getToken();

      if (!token) {
        router.replace("/sign-in");
        return;
      }

      setAuthToken(token);

      // Converter DD/MM/AAAA para YYYY-MM-DD
      const dateISO = dateBRToISO(expenseDate);

      if (!dateISO) {
        throw new Error("Data inválida.");
      }

      // POST /api/v1/activities/:id/expenses
      await expenseService.create(activityId, {
        description: normalizedDescription,
        amount: parsedAmount,
        category,
        expense_date: dateISO,
        paid_by_participant_id: paidByParticipantId,
        ...(splitMode === "custom"
          ? { participant_ids: selectedParticipantIds }
          : {}),
      });

      goBack();
    } catch (error: unknown) {
      let message =
        "Não foi possível cadastrar a despesa.";

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (!error.response) {
          message = "Não foi possível conectar à API.";
        } else if (status === 400) {
          message =
            "Verifique os dados informados para a despesa.";
        } else if (status === 401) {
          message = "Sua sessão expirou.";
        } else if (status === 404) {
          message =
            "Atividade ou participante não encontrado.";
        }
      }

      showError(message);
    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // 8. MENSAGENS
  // ========================================

  function showError(message: string) {
    if (Platform.OS === "web") {
      window.alert(message);
    } else {
      Alert.alert("Atenção", message);
    }
  }

  // ========================================
  // 9. CARREGAMENTO
  // ========================================

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />

        <Text style={styles.helper}>
          Carregando participantes...
        </Text>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {loadError}
        </Text>

        <Button
          title="Voltar"
          variant="secondary"
          onPress={goBack}
        />
      </View>
    );
  }

  // ========================================
  // 10. FORMULÁRIO
  // ========================================

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={
        Platform.OS === "ios" ? "padding" : undefined
      }
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>

          <Text style={styles.logo}>
            ◆ TASK COST SPLIT
          </Text>

          <Text style={styles.title}>
            Nova despesa
          </Text>

          <Text style={styles.subtitle}>
            Registre um gasto desta atividade.
          </Text>

          {/* DESCRIÇÃO */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Descrição *
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Ex.: Combustível"
              placeholderTextColor={theme.colors.textSecondary}
              value={description}
              onChangeText={setDescription}
              maxLength={150}
              editable={!saving}
            />
          </View>

          {/* VALOR */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Valor (R$) *
            </Text>

            <TextInput
              style={styles.input}
              placeholder="0,00"
              placeholderTextColor={theme.colors.textSecondary}
              value={amount}
              onChangeText={(value) => setAmount(maskCurrencyBR(value))}
              keyboardType="number-pad"
              editable={!saving}
            />

            <Text style={styles.helper}>
              Digite apenas números. Pontos e vírgula serão adicionados automaticamente.
            </Text>
          </View>

          {/* DATA */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Data da despesa *
            </Text>

            <TextInput
              style={styles.input}
              placeholder="DD/MM/AAAA"
              placeholderTextColor={theme.colors.textSecondary}
              value={expenseDate}
              onChangeText={(value) =>
                setExpenseDate(maskDateBR(value))
              }
              keyboardType="number-pad"
              maxLength={10}
              editable={!saving}
            />
          </View>

          {/* CATEGORIAS */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Categoria *
            </Text>

            <View style={styles.options}>
              {categories.map((item) => {
                const selected =
                  category === item.value;

                return (
                  <Pressable
                    key={item.value}
                    disabled={saving}
                    onPress={() =>
                      setCategory(item.value)
                    }
                    style={[
                      styles.option,
                      selected && styles.optionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selected && styles.optionTextSelected,
                      ]}
                    >
                      {item.label}
                    </Text>

                    {selected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={theme.colors.primary}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* QUEM PAGOU */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Quem pagou? *
            </Text>

            {participants.length === 0 ? (
              <View style={styles.empty}>
                <Text style={styles.helper}>
                  Cadastre pelo menos um participante
                  antes de registrar despesas.
                </Text>
              </View>
            ) : (
              <View style={styles.options}>
                {participants.map((participant) => {
                  const selected =
                    paidByParticipantId === participant.id;

                  return (
                    <Pressable
                      key={participant.id}
                      disabled={saving}
                      onPress={() =>
                        setPaidByParticipantId(participant.id)
                      }
                      style={[
                        styles.option,
                        selected && styles.optionSelected,
                      ]}
                    >
                      <View style={styles.participantInfo}>
                        <Text style={styles.optionText}>
                          {participant.name}
                        </Text>

                        {!!participant.email && (
                          <Text style={styles.helper}>
                            {participant.email}
                          </Text>
                        )}
                      </View>

                      <Ionicons
                        name={
                          selected
                            ? "radio-button-on"
                            : "radio-button-off"
                        }
                        size={21}
                        color={
                          selected
                            ? theme.colors.primary
                            : theme.colors.textSecondary
                        }
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {/* DIVISÃO DA DESPESA */}

          <View style={styles.field}>
            <Text style={styles.label}>Como dividir esta despesa? *</Text>

            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: splitMode === "all" }}
              disabled={saving}
              onPress={() => setSplitMode("all")}
              style={[styles.option, splitMode === "all" && styles.optionSelected]}
            >
              <Text style={styles.optionText}>Entre todos os participantes</Text>
              <Ionicons
                name={splitMode === "all" ? "radio-button-on" : "radio-button-off"}
                size={21}
                color={splitMode === "all" ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Pressable>

            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: splitMode === "custom" }}
              disabled={saving}
              onPress={() => setSplitMode("custom")}
              style={[styles.option, splitMode === "custom" && styles.optionSelected]}
            >
              <Text style={styles.optionText}>Selecionar participantes</Text>
              <Ionicons
                name={splitMode === "custom" ? "radio-button-on" : "radio-button-off"}
                size={21}
                color={splitMode === "custom" ? theme.colors.primary : theme.colors.textSecondary}
              />
            </Pressable>

            {splitMode === "custom" && (
              <View style={styles.options}>
                <Text style={styles.helper}>
                  Marque quem deve participar desta despesa.
                  Quem pagou não precisa necessariamente estar selecionado.
                </Text>

                {participants.map((participant) => {
                  const selected = selectedParticipantIds.includes(participant.id);

                  return (
                    <Pressable
                      key={participant.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      disabled={saving}
                      onPress={() => toggleSplitParticipant(participant.id)}
                      style={[styles.option, selected && styles.optionSelected]}
                    >
                      <Text style={styles.optionText}>{participant.name}</Text>
                      <Ionicons
                        name={selected ? "checkbox" : "square-outline"}
                        size={22}
                        color={selected ? theme.colors.primary : theme.colors.textSecondary}
                      />
                    </Pressable>
                  );
                })}

                <Text style={styles.helper}>
                  {selectedParticipantIds.length} participante(s) selecionado(s).
                  {selectedParticipantIds.length > 0 && parseCurrencyBR(amount) !== null
                    ? ` Valor aproximado por pessoa: ${new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      }).format(parseCurrencyBR(amount)! / selectedParticipantIds.length)}`
                    : ""}
                </Text>
              </View>
            )}
          </View>

          {/* SALVAR */}

          {saving ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator
                color={theme.colors.primary}
              />

              <Text style={styles.helper}>
                Salvando despesa...
              </Text>
            </View>
          ) : (
            <Button
              title="Salvar despesa"
              onPress={handleSave}
            />
          )}

          {/* CANCELAR */}

          <Button
            title="Cancelar"
            variant="secondary"
            onPress={() => {
              if (!saving) goBack();
            }}
          />

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ========================================
// 11. ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 16,
  },

  scrollContent: {
    flexGrow: 1,
    padding: 24,
    paddingVertical: 40,
  },

  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    gap: 20,
  },

  logo: {
    color: theme.colors.primary,
    fontWeight: "bold",
    fontSize: 18,
    letterSpacing: 2,
    textAlign: "center",
    marginBottom: 12,
  },

  title: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: "bold",
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    marginBottom: 12,
  },

  field: {
    gap: 10,
  },

  label: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: "600",
  },

  input: {
    backgroundColor: "#18181F",
    color: theme.colors.text,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#34343E",
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
  },

  helper: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 19,
  },

  options: {
    gap: 10,
  },

  option: {
    backgroundColor: "#18181F",
    borderWidth: 1,
    borderColor: "#34343E",
    borderRadius: 12,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  optionSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: "#123B2C",
  },

  optionText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: "600",
  },

  optionTextSelected: {
    color: theme.colors.primary,
  },

  participantInfo: {
    flex: 1,
    gap: 5,
  },

  empty: {
    padding: 20,
    backgroundColor: "#18181F",
    borderRadius: 12,
  },

  centerLoading: {
    alignItems: "center",
    gap: 12,
    padding: 16,
  },

  errorText: {
    color: "#EF4444",
    textAlign: "center",
    fontSize: 14,
  },
});
