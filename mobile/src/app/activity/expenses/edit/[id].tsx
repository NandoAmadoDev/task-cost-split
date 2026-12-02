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

import { Button } from "../../../../components/ui/Button";
import { theme } from "../../../../styles/theme";

import { expenseService } from "../../../../services/expense.service";
import { participantService } from "../../../../services/participant.service";
import { setAuthToken } from "../../../../services/api";
import { getToken } from "../../../../utils/auth-storage";

import {
  dateBRToISO,
  dateISOToBR,
  isValidDateBR,
  maskDateBR,
} from "../../../../utils/date-br";

import {
  maskCurrencyBR,
  parseCurrencyBR,
  formatCurrencyInputBR,
} from "../../../../utils/currency-br";

import type { Participant } from "../../../../types/participant";

// ========================================
// 1. CATEGORIAS DE DESPESAS
// ========================================

const categories = [
  { value: "food", label: "Alimentação" },
  { value: "transport", label: "Transporte" },
  { value: "accommodation", label: "Hospedagem" },
  { value: "entertainment", label: "Lazer" },
  { value: "other", label: "Outros" },
] as const;

type Category = (typeof categories)[number]["value"];

// ========================================
// 3. TELA DE EDIÇÃO
// ========================================

export default function EditExpense() {
  const router = useRouter();

  // ID da despesa e da atividade
  const { id, activityId } = useLocalSearchParams<{
    id: string;
    activityId: string;
  }>();

  // Dados do formulário
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] =
    useState<Category>("other");

  const [expenseDate, setExpenseDate] = useState("");

  const [
    paidByParticipantId,
    setPaidByParticipantId,
  ] = useState("");

  // Participantes disponíveis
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

  // Controle da interface
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  // ========================================
  // 4. EXIBIR ERROS
  // ========================================

  function showError(message: string) {
    if (Platform.OS === "web") {
      window.alert(message);
    } else {
      Alert.alert("Atenção", message);
    }
  }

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
  // 6. CARREGAR DESPESA E PARTICIPANTES
  //
  // GET /activities/:id/expenses/:expenseId
  // GET /activities/:id/participants
  // ========================================

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadExpense() {
        setLoading(true);
        setLoadError("");

        try {
          const token = await getToken();

          if (!active) return;

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          if (!activityId || !id) {
            throw new Error("Identificação inválida.");
          }

          setAuthToken(token);

          // Carregar despesa e participantes
          // simultaneamente.
          const [expense, participantsData] =
            await Promise.all([
              expenseService.getById(activityId, id),
              participantService.getAll(activityId),
            ]);

          if (!active) return;

          // Preencher formulário com os dados
          // existentes no banco.
          setDescription(expense.description);

          setAmount(
            formatCurrencyInputBR(expense.amount)
          );

          const validCategory = categories.find(
            (item) => item.value === expense.category
          );

          setCategory(
            validCategory
              ? validCategory.value
              : "other"
          );

          setExpenseDate(
            dateISOToBR(expense.expense_date)
          );

          setPaidByParticipantId(
            expense.paid_by_participant_id
          );

          setParticipants(participantsData);

          // Despesas antigas continuam com divisão entre todos.
          const savedIds = expense.participant_ids;
          if (Array.isArray(savedIds) && savedIds.length > 0) {
            setSplitMode("custom");
            setSelectedParticipantIds(savedIds);
          } else {
            setSplitMode("all");
            setSelectedParticipantIds([]);
          }

        } catch {
          if (active) {
            setLoadError(
              "Não foi possível carregar a despesa."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadExpense();

      return () => {
        active = false;
      };
    }, [activityId, id, router])
  );

  // ========================================
  // 7. SALVAR ALTERAÇÕES
  //
  // PUT /activities/:id/expenses/:expenseId
  // ========================================

  async function handleSave() {
    if (saving) return;

    if (!activityId || !id) {
      showError("Despesa ou atividade inválida.");
      return;
    }

    const normalizedDescription =
      description.trim();

    // Validar descrição
    if (
      normalizedDescription.length < 2 ||
      normalizedDescription.length > 150
    ) {
      showError(
        "A descrição deve ter entre 2 e 150 caracteres."
      );
      return;
    }

    // Validar valor
    const parsedAmount = parseCurrencyBR(amount);

    if (parsedAmount === null) {
      showError(
        "Informe um valor válido. Exemplo: 350,50."
      );
      return;
    }

    // Validar data
    if (!isValidDateBR(expenseDate)) {
      showError(
        "Informe uma data válida no formato DD/MM/AAAA."
      );
      return;
    }

    // Validar participante
    if (
      !paidByParticipantId ||
      !participants.some(
        (item) => item.id === paidByParticipantId
      )
    ) {
      showError(
        "Selecione um participante válido."
      );
      return;
    }

    const dateISO = dateBRToISO(expenseDate);

    if (!dateISO) {
      showError("Data inválida.");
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

      // Atualizar registro no PostgreSQL
      // por meio da API.
      await expenseService.update(
        activityId,
        id,
        {
          description: normalizedDescription,
          amount: parsedAmount,
          category,
          expense_date: dateISO,
          paid_by_participant_id:
            paidByParticipantId,
          participant_ids: splitMode === "custom"
            ? selectedParticipantIds
            : null,
        }
      );

      // Retornar aos detalhes da atividade.
      // A listagem e o total serão recarregados.
      goBack();

    } catch (error: unknown) {
      let message =
        "Não foi possível atualizar a despesa.";

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (!error.response) {
          message =
            "Não foi possível conectar à API.";
        } else if (status === 400) {
          message =
            "Verifique os dados informados.";
        } else if (status === 401) {
          message =
            "Sua sessão expirou. Entre novamente.";
        } else if (status === 404) {
          message =
            "Despesa ou participante não encontrado.";
        }
      }

      showError(message);
    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // 8. CARREGAMENTO
  // ========================================

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />

        <Text style={styles.helper}>
          Carregando despesa...
        </Text>
      </View>
    );
  }

  // ========================================
  // 9. ERRO AO CARREGAR
  // ========================================

  if (loadError) {
    return (
      <View style={styles.center}>
        <Ionicons
          name="alert-circle-outline"
          size={36}
          color="#EF4444"
        />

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
        Platform.OS === "ios"
          ? "padding"
          : undefined
      }
    >
      <ScrollView
        contentContainerStyle={
          styles.scrollContent
        }
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>

          {/* LOGO */}

          <Text style={styles.logo}>
            ◆ TASK COST SPLIT
          </Text>

          {/* TÍTULO */}

          <Text style={styles.title}>
            Editar despesa
          </Text>

          <Text style={styles.subtitle}>
            Atualize as informações do gasto.
          </Text>

          {/* DESCRIÇÃO */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Descrição *
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Ex.: Combustível"
              placeholderTextColor={
                theme.colors.textSecondary
              }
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
              placeholderTextColor={
                theme.colors.textSecondary
              }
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
              placeholderTextColor={
                theme.colors.textSecondary
              }
              value={expenseDate}
              onChangeText={(value) =>
                setExpenseDate(
                  maskDateBR(value)
                )
              }
              keyboardType="number-pad"
              maxLength={10}
              editable={!saving}
            />
          </View>

          {/* CATEGORIA */}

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
                      selected &&
                        styles.optionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selected &&
                          styles.optionTextSelected,
                      ]}
                    >
                      {item.label}
                    </Text>

                    {selected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={19}
                        color={
                          theme.colors.primary
                        }
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* PARTICIPANTE RESPONSÁVEL */}

          <View style={styles.field}>
            <Text style={styles.label}>
              Quem pagou? *
            </Text>

            <View style={styles.options}>
              {participants.map((participant) => {
                const selected =
                  paidByParticipantId ===
                  participant.id;

                return (
                  <Pressable
                    key={participant.id}
                    disabled={saving}
                    onPress={() =>
                      setPaidByParticipantId(
                        participant.id
                      )
                    }
                    style={[
                      styles.option,
                      selected &&
                        styles.optionSelected,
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
                Salvando alterações...
              </Text>
            </View>
          ) : (
            <Button
              title="Salvar alterações"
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
