import { useCallback, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Text,
  View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import { createStaticPixCode } from "../../utils/pix-brcode";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";

import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Button } from "../../components/ui/Button";
import { theme } from "../../styles/theme";

import { activityService } from "../../services/activity.service";
import { participantService } from "../../services/participant.service";
import { expenseService, type Expense } from "../../services/expense.service";
import { settlementService, type Settlement } from "../../services/settlement.service";
import { maskCurrencyBR, parseCurrencyBR, formatCurrencyInputBR } from "../../utils/currency-br";

import { getToken } from "../../utils/auth-storage";
import { api, setAuthToken } from "../../services/api";

import type {
  Activity,
  ActivityStatus,
} from "../../types/activity";

import type { Participant } from "../../types/participant";

// Resposta da rota GET /activities/:id/split
// Valores positivos em balance = receber; negativos = pagar.
type SplitBalance = {
  participant_id: string;
  name: string;
  paid: number;
  share: number;
  balance: number;
};

type SplitTransfer = {
  from_participant_id: string;
  from_name: string;
  to_participant_id: string;
  to_name: string;
  amount: number;
};

type SplitResult = {
  total: number;
  participant_count: number;
  expense_count: number;
  balances: SplitBalance[];
  transfers: SplitTransfer[];
  settlement_count?: number;
  settlements_total?: number;
  pending_balances?: Array<{ participant_id: string; name: string; balance: number }>;
  pending_transfers?: SplitTransfer[];
};

// ========================================
// 1. FORMATAÇÃO DE DATAS
// ========================================

function formatDate(value: string | null): string {
  if (!value) return "Não informada";

  const [year, month, day] = value.split("-");

  if (!year || !month || !day) return value;

  return `${day}/${month}/${year}`;
}

// ========================================
// 2. DESCRIÇÃO DO STATUS
// ========================================

function getStatusLabel(status: ActivityStatus): string {
  switch (status) {
    case "active":
      return "Em andamento";

    case "completed":
      return "Concluída";

    case "cancelled":
      return "Cancelada";

    default:
      return status;
  }
}

// ========================================
// 3. FORMATAÇÃO DE DESPESAS
// ========================================

function formatCurrency(value: number | string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Valor indisponível";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

const expenseCategoryLabels: Record<string, string> = {
  food: "Alimentação",
  transport: "Transporte",
  accommodation: "Hospedagem",
  entertainment: "Lazer",
  other: "Outros",
};

// ========================================
// 4. TELA DE DETALHES DA ATIVIDADE
// ========================================

export default function ActivityDetails() {
  const router = useRouter();

  // Recuperar ID informado na rota
  const { id } = useLocalSearchParams<{ id: string }>();

  // Dados da atividade
  const [activity, setActivity] = useState<Activity | null>(
    null
  );

  // Participantes vinculados à atividade
  const [participants, setParticipants] = useState<
    Participant[]
  >([]);

  // Despesas vinculadas à atividade
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Divisão automática calculada no backend.
  const [split, setSplit] = useState<SplitResult | null>(null);
  const [splitError, setSplitError] = useState("");

  // Pagamentos e acertos da atividade.
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [settlementsError, setSettlementsError] = useState("");
  const [settlementSaving, setSettlementSaving] = useState(false);
  const [settlementDeletingId, setSettlementDeletingId] = useState<string | null>(null);
  const [selectedTransfer, setSelectedTransfer] = useState<SplitTransfer | null>(null);
  const [settlementAmount, setSettlementAmount] = useState("");
  const [settlementNote, setSettlementNote] = useState("");
  const [pixCode, setPixCode] = useState("");

  // Etapa 11.10: controla a seção aberta, sem desmontar os dados da atividade.
  const [expandedSection, setExpandedSection] = useState<string>("expenses");

  // Controles de carregamento
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  // Mensagens de erro
  const [error, setError] = useState("");
  const [participantsError, setParticipantsError] =
    useState("");
  const [expensesError, setExpensesError] = useState("");

  // Total da atividade (o PostgreSQL pode devolver NUMERIC como string)
  const totalExpenses = expenses.reduce((total, expense) => {
    const amount = Number(expense.amount);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);

  function notifyPaymentError(message: string) {
    if (Platform.OS === "web") window.alert(message);
    else Alert.alert("Atenção", message);
  }

  async function refreshSettlements(activityId: string) {
    try {
      const data = await settlementService.getAll(activityId);
      setSettlements(data);
      setSettlementsError("");
    } catch {
      setSettlementsError("Não foi possível atualizar o histórico de pagamentos.");
    }
  }

  // Reconsulta os saldos após excluir uma despesa ou participante.
  async function refreshSplit(activityId: string) {
    try {
      const response = await api.get<SplitResult>(
        `/activities/${encodeURIComponent(activityId)}/split`
      );
      setSplit(response.data);
      setSplitError("");
    } catch {
      setSplit(null);
      setSplitError("Não foi possível atualizar a divisão de custos.");
    }
  }

  // ========================================
  // 4. CONSULTAR ATIVIDADE E PARTICIPANTES
  //
  // Executa quando a tela recebe foco.
  // ========================================

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadDetails() {
        setLoading(true);
        setError("");
        setParticipantsError("");
        setExpensesError("");
        setSplitError("");
        setSplit(null);
        setSettlementsError("");
        setSettlements([]);
        setSelectedTransfer(null);
        setPixCode("");

        try {
          // Recuperar autenticação
          const token = await getToken();

          if (!active) return;

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          setAuthToken(token);

          if (!id || typeof id !== "string") {
            throw new Error("ID da atividade inválido.");
          }

          // Consultar atividade
          const activityData =
            await activityService.getById(id);

          if (!active) return;

          setActivity(activityData);

          // Consultar participantes da atividade
          try {
            const participantsData =
              await participantService.getAll(id);

            if (active) {
              setParticipants(participantsData);
            }
          } catch {
            // Falha nos participantes não impede
            // a exibição dos dados da atividade.
            if (active) {
              setParticipants([]);
              setParticipantsError(
                "Não foi possível carregar os participantes."
              );
            }
          }

          // Consultar despesas sem prejudicar a exibição da atividade
          try {
            const expensesData = await expenseService.getAll(id);
            if (active) setExpenses(expensesData);
          } catch {
            if (active) {
              setExpenses([]);
              setExpensesError("Não foi possível carregar as despesas.");
            }
          }

          // Consultar saldos e transferências calculados pela API.
          // Essa consulta não modifica os registros financeiros.
          try {
            const response = await api.get<SplitResult>(
              `/activities/${encodeURIComponent(id)}/split`
            );
            if (active) setSplit(response.data);
          } catch {
            if (active) {
              setSplit(null);
              setSplitError("Não foi possível carregar a divisão de custos.");
            }
          }

          try {
            const history = await settlementService.getAll(id);
            if (active) setSettlements(history);
          } catch {
            if (active) setSettlementsError("Não foi possível carregar o histórico de pagamentos.");
          }
        } catch {
          if (active) {
            setError(
              "Não foi possível carregar os detalhes da atividade."
            );
            setActivity(null);
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadDetails();

      return () => {
        active = false;
      };
    }, [id, router])
  );

  // ========================================
  // EDITAR E EXCLUIR PARTICIPANTES
  // ========================================

  function handleEditParticipant(participant: Participant) {
    if (!id || deletingId) return;
    setMenuOpenId(null);
    router.push({
      pathname: "/activity/participants/edit/[id]",
      params: { id: participant.id, activityId: id },
    });
  }

  async function deleteParticipant(participant: Participant) {
    if (!id || deletingId) return;
    setDeletingId(participant.id);
    setMenuOpenId(null);

    try {
      await participantService.remove(id, participant.id);
      // Atualiza a listagem e o contador sem recarregar a tela.
      setParticipants((current) =>
        current.filter((item) => item.id !== participant.id)
      );
      await refreshSplit(id);
    } catch {
      const message = "Não foi possível excluir o participante.";
      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }
    } finally {
      setDeletingId(null);
    }
  }

  function confirmDeleteParticipant(participant: Participant) {
    if (deletingId) return;
    const message = `Deseja realmente excluir o participante "${participant.name}"?`;

    if (Platform.OS === "web") {
      if (window.confirm(message)) {
        void deleteParticipant(participant);
      }
      return;
    }

    Alert.alert("Excluir participante", message, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => void deleteParticipant(participant),
      },
    ]);
  }

  // ========================================
  // EDITAR E EXCLUIR DESPESAS
  // ========================================

  function handleEditExpense(expense: Expense) {
    if (!id || deletingExpenseId) return;
    setMenuOpenId(null);
    router.push({
      pathname: "/activity/expenses/edit/[id]",
      params: { id: expense.id, activityId: id },
    });
  }

  async function deleteExpense(expense: Expense) {
    if (!id || deletingExpenseId) return;
    setDeletingExpenseId(expense.id);
    setMenuOpenId(null);

    try {
      await expenseService.remove(id, expense.id);
      // Recalcula automaticamente o total a partir da lista atualizada.
      setExpenses((current) =>
        current.filter((item) => item.id !== expense.id)
      );
      await refreshSplit(id);
    } catch {
      const message = "Não foi possível excluir a despesa.";
      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }
    } finally {
      setDeletingExpenseId(null);
    }
  }

  function confirmDeleteExpense(expense: Expense) {
    if (deletingExpenseId) return;
    const message = `Deseja realmente excluir a despesa "${expense.description}"?`;

    if (Platform.OS === "web") {
      if (window.confirm(message)) void deleteExpense(expense);
      return;
    }

    Alert.alert("Excluir despesa", message, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () => void deleteExpense(expense),
      },
    ]);
  }

  // ========================================
  // PAGAMENTOS — REGISTRAR / CANCELAR
  // ========================================

  function startPayment(transfer: SplitTransfer) {
    setSelectedTransfer(transfer);
    setSettlementAmount(formatCurrencyInputBR(transfer.amount));
    setSettlementNote("");
    setPixCode("");
  }

  function generatePix() {
    if (!selectedTransfer) return;
    const receiver = participants.find(
      (person) => person.id === selectedTransfer.to_participant_id
    );
    if (!receiver?.pix_key || !receiver.pix_holder_name || !receiver.pix_city) {
      notifyPaymentError(
        "O recebedor ainda não possui chave PIX, titular e cidade cadastrados. Edite os dados do participante."
      );
      return;
    }
    const amount = parseCurrencyBR(settlementAmount);
    const cents = amount == null ? 0 : Math.round(amount * 100);
    const maximum = Math.round(Number(selectedTransfer.amount) * 100);
    if (cents <= 0 || cents > maximum) {
      notifyPaymentError(`Informe um valor entre R$ 0,01 e ${formatCurrency(selectedTransfer.amount)}.`);
      return;
    }
    try {
      const code = createStaticPixCode({
        key: receiver.pix_key,
        holderName: receiver.pix_holder_name,
        city: receiver.pix_city,
        amount: cents / 100,
      });
      setPixCode(code);
    } catch (error) {
      notifyPaymentError(error instanceof Error ? error.message : "Não foi possível gerar o PIX.");
    }
  }

  async function copyPix() {
    if (!pixCode) return;
    try {
      await Clipboard.setStringAsync(pixCode);
      if (Platform.OS === "web") window.alert("Código PIX copiado!");
      else Alert.alert("PIX", "Código Copia e Cola copiado!");
    } catch {
      notifyPaymentError("Não foi possível copiar o código PIX.");
    }
  }

  async function registerPayment() {
    if (!id || !selectedTransfer || settlementSaving) return;
    const value = parseCurrencyBR(settlementAmount);
    const maxCents = Math.round(Number(selectedTransfer.amount) * 100);
    const enteredCents = value === null ? 0 : Math.round(value * 100);
    if (enteredCents <= 0 || enteredCents > maxCents) {
      notifyPaymentError(`Informe um valor entre R$ 0,01 e ${formatCurrency(selectedTransfer.amount)}.`);
      return;
    }
    if (settlementNote.trim().length > 500) {
      notifyPaymentError("A observação deve ter no máximo 500 caracteres.");
      return;
    }
    setSettlementSaving(true);
    try {
      await settlementService.create(id, {
        from_participant_id: selectedTransfer.from_participant_id,
        to_participant_id: selectedTransfer.to_participant_id,
        amount: value!,
        note: settlementNote.trim() || null,
      });
      setSelectedTransfer(null);
      setPixCode("");
      setSettlementAmount("");
      setSettlementNote("");
      await Promise.all([refreshSplit(id), refreshSettlements(id)]);
    } catch (error: unknown) {
      const message = typeof error === "object" && error !== null &&
        "response" in error &&
        typeof (error as { response?: { data?: { message?: unknown } } }).response?.data?.message === "string"
        ? String((error as { response?: { data?: { message?: string } } }).response?.data?.message)
        : "Não foi possível registrar o pagamento. Confira o saldo pendente.";
      notifyPaymentError(message);
      await refreshSplit(id);
    } finally {
      setSettlementSaving(false);
    }
  }

  async function removePayment(payment: Settlement) {
    if (!id || settlementDeletingId) return;
    setSettlementDeletingId(payment.id);
    try {
      await settlementService.remove(id, payment.id);
      await Promise.all([refreshSplit(id), refreshSettlements(id)]);
    } catch {
      notifyPaymentError("Não foi possível cancelar o registro de pagamento.");
    } finally {
      setSettlementDeletingId(null);
    }
  }

  function confirmRemovePayment(payment: Settlement) {
    const message = `Cancelar o registro de ${formatCurrency(payment.amount)} de ${payment.from_name} para ${payment.to_name}?`;
    if (Platform.OS === "web") {
      if (window.confirm(message)) void removePayment(payment);
      return;
    }
    Alert.alert("Cancelar pagamento", message, [
      { text: "Voltar", style: "cancel" },
      { text: "Cancelar pagamento", style: "destructive", onPress: () => void removePayment(payment) },
    ]);
  }

  // ========================================
  // 5. CARREGAMENTO
  // ========================================

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />
        <Text style={styles.loadingText}>
          Carregando atividade...
        </Text>
      </View>
    );
  }

  // ========================================
  // 6. ERRO AO CONSULTAR ATIVIDADE
  // ========================================

  if (error || !activity) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {error || "Atividade não encontrada."}
        </Text>

        <Button
          title="Voltar para Home"
          variant="secondary"
          onPress={() => router.replace("/home")}
        />
      </View>
    );
  }

  // ========================================
  // 7. INTERFACE
  // ========================================

  return (
    <GestureHandlerRootView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>

          {/* LOGO */}

          <Text style={styles.logo}>
            ◆ TASK COST SPLIT
          </Text>

          {/* TÍTULO */}

          <Text style={styles.title}>
            {activity.title}
          </Text>

          {/* Resumo visível mesmo com as seções recolhidas. */}
          <View style={styles.overviewCard}>
            <View style={styles.overviewTitleRow}>
              <Text style={styles.label}>Total de despesas</Text>
              <Ionicons name="wallet-outline" size={20} color={theme.colors.primary} />
            </View>
            <Text style={styles.overviewTotal}>{formatCurrency(totalExpenses)}</Text>
            <Text style={styles.overviewMeta}>
              {participants.length} participante(s) · {expenses.length} despesa(s)
            </Text>
          </View>

          <View style={styles.accordionSection}>
            <Pressable
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityState={{ expanded: expandedSection === "details" }}
              accessibilityLabel="Informações da atividade"
              onPress={() => {
                setMenuOpenId(null);
                setExpandedSection((current) => current === "details" ? "" : "details");
              }}
            >
              <Ionicons name="information-circle-outline" size={22} color={theme.colors.primary} />
              <Text style={styles.accordionTitle}>Informações da atividade</Text>
              <Ionicons
                name={expandedSection === "details" ? "chevron-up" : "chevron-down"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {expandedSection === "details" && (
              <View style={styles.accordionBody}>
          {/* =================================
              INFORMAÇÕES DA ATIVIDADE
          ================================= */}

          <View style={styles.card}>

            <Text style={styles.label}>
              Nome da atividade
            </Text>

            <Text style={styles.value}>
              {activity.title}
            </Text>

            <Text style={styles.label}>
              Status
            </Text>

            <Text style={styles.status}>
              {getStatusLabel(activity.status)}
            </Text>

            <Text style={styles.label}>
              Descrição
            </Text>

            <Text style={styles.value}>
              {activity.description || "Não informada"}
            </Text>

            {/* DATAS */}

            <View style={styles.dateRow}>
              <View style={styles.dateColumn}>
                <Text style={styles.label}>
                  Início
                </Text>

                <Text style={styles.value}>
                  {formatDate(activity.start_date)}
                </Text>
              </View>

              <View style={styles.dateColumn}>
                <Text style={styles.label}>
                  Término
                </Text>

                <Text style={styles.value}>
                  {formatDate(activity.end_date)}
                </Text>
              </View>
            </View>
          </View>

              </View>
            )}
          </View>

          <View style={styles.accordionSection}>
            <Pressable
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityState={{ expanded: expandedSection === "participants" }}
              accessibilityLabel="Participantes"
              onPress={() => {
                setMenuOpenId(null);
                setExpandedSection((current) => current === "participants" ? "" : "participants");
              }}
            >
              <Ionicons name="people-outline" size={22} color={theme.colors.primary} />
              <Text style={styles.accordionTitle}>Participantes</Text>
              <View style={styles.countBadge}><Text style={styles.countText}>{participants.length}</Text></View>
              <Ionicons
                name={expandedSection === "participants" ? "chevron-up" : "chevron-down"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {expandedSection === "participants" && (
              <View style={styles.accordionBody}>
          {/* =================================
              PARTICIPANTES DA ATIVIDADE
          ================================= */}

          <View style={[styles.participantsSection, Platform.OS === "web" && styles.webCompactSection]}>

            {/* CABEÇALHO */}



            {/* ERRO NA CONSULTA */}

            {!!participantsError && (
              <View style={styles.emptyParticipants}>
                <Ionicons
                  name="alert-circle-outline"
                  size={28}
                  color="#EF4444"
                />

                <Text style={styles.errorText}>
                  {participantsError}
                </Text>
              </View>
            )}

            {/* NENHUM PARTICIPANTE */}

            {!participantsError &&
              participants.length === 0 && (
                <View style={styles.emptyParticipants}>
                  <Ionicons
                    name="people-outline"
                    size={36}
                    color={theme.colors.textSecondary}
                  />

                  <Text style={styles.emptyTitle}>
                    Nenhum participante cadastrado
                  </Text>

                  <Text style={styles.emptyText}>
                    Esta atividade ainda não possui
                    participantes.
                  </Text>
                </View>
              )}

            {!participantsError && participants.length > 0 && (
              <Text style={styles.participantsHint}>
                {Platform.OS === "web"
                  ? "Use ⋯ para editar ou excluir participantes."
                  : "Deslize o participante para editar ou excluir."}
              </Text>
            )}

            {/* LISTAGEM DE PARTICIPANTES */}

            {!participantsError &&
              participants.map((participant, index) => {
                const participantCard = (
                  <View style={[styles.participantCard, Platform.OS === "web" && styles.webCompactParticipantCard]}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {participant.name.charAt(0).toUpperCase()}
                      </Text>
                    </View>

                    <View style={styles.participantInfo}>
                      <Text style={styles.participantName}>
                        {participant.name}
                      </Text>
                      <Text style={styles.participantEmail}>
                        {participant.email || "E-mail não informado"}
                      </Text>
                    </View>

                    <Ionicons
                      name="person-circle-outline"
                      size={22}
                      color={theme.colors.primary}
                    />
                  </View>
                );

                // Web: botão de opções ao lado do cartão; ações aparecem abaixo,
                // no fluxo normal da página, sem sobrepor botões ou outras informações.
                if (Platform.OS === "web") {
                  const isOpen = menuOpenId === participant.id;
                  return (
                    <View key={participant.id} style={styles.webItemWrapper}>
                      <View style={styles.webItemRow}>
                        <View style={styles.webItemContent}>{participantCard}</View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Opções de ${participant.name}`}
                          accessibilityState={{ expanded: isOpen }}
                          onPress={() => setMenuOpenId(isOpen ? null : participant.id)}
                          style={styles.webItemOptionsButton}
                        >
                          <Ionicons name="ellipsis-horizontal" size={19} color={theme.colors.text} />
                        </Pressable>
                      </View>
                      {isOpen && (
                        <View style={styles.webInlineActions}>
                          <Pressable
                            accessibilityRole="button"
                            style={styles.webInlineAction}
                            onPress={() => handleEditParticipant(participant)}
                          >
                            <Ionicons name="create-outline" size={18} color="#F59E0B" />
                            <Text style={styles.webMenuText}>Editar</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            style={styles.webInlineAction}
                            disabled={!!deletingId}
                            onPress={() => confirmDeleteParticipant(participant)}
                          >
                            <Ionicons name="trash-outline" size={18} color="#EF4444" />
                            <Text style={styles.webMenuText}>Excluir</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                }

                // Android/iOS: direita revela Editar; esquerda revela Excluir.
                return (
                  <View key={participant.id} style={styles.participantWrapper}>
                    <Swipeable
                      friction={2}
                      leftThreshold={40}
                      rightThreshold={40}
                      overshootLeft={false}
                      overshootRight={false}
                      containerStyle={styles.swipeContainer}
                      renderLeftActions={() => (
                        <Pressable
                          style={[styles.swipeAction, styles.editAction]}
                          accessibilityRole="button"
                          accessibilityLabel={`Editar ${participant.name}`}
                          onPress={() => handleEditParticipant(participant)}
                        >
                          <Ionicons name="create-outline" size={23} color="#FFFFFF" />
                          <Text style={styles.swipeActionText}>Editar</Text>
                        </Pressable>
                      )}
                      renderRightActions={() => (
                        <Pressable
                          style={[styles.swipeAction, styles.deleteAction]}
                          accessibilityRole="button"
                          accessibilityLabel={`Excluir ${participant.name}`}
                          disabled={!!deletingId}
                          onPress={() => confirmDeleteParticipant(participant)}
                        >
                          {deletingId === participant.id ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Ionicons name="trash-outline" size={23} color="#FFFFFF" />
                          )}
                          <Text style={styles.swipeActionText}>Excluir</Text>
                        </Pressable>
                      )}
                    >
                      {participantCard}
                    </Swipeable>
                  </View>
                );
              })}

          </View>

          {/* =================================
              ADICIONAR PARTICIPANTE
          ================================= */}

          <Button
            title="+ Adicionar participante"
            onPress={() =>
              router.push({
                pathname: "/activity/participants/create",
                params: { activityId: activity.id },
              })
            }
          />

              </View>
            )}
          </View>

          <View style={styles.accordionSection}>
            <Pressable
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityState={{ expanded: expandedSection === "expenses" }}
              accessibilityLabel="Despesas"
              onPress={() => {
                setMenuOpenId(null);
                setExpandedSection((current) => current === "expenses" ? "" : "expenses");
              }}
            >
              <Ionicons name="receipt-outline" size={22} color={theme.colors.primary} />
              <Text style={styles.accordionTitle}>Despesas</Text>
              <View style={styles.countBadge}><Text style={styles.countText}>{expenses.length}</Text></View>
              <Ionicons
                name={expandedSection === "expenses" ? "chevron-up" : "chevron-down"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {expandedSection === "expenses" && (
              <View style={styles.accordionBody}>
          {/* =================================
              DESPESAS DA ATIVIDADE
          ================================= */}

          <View style={[styles.participantsSection, Platform.OS === "web" && styles.webCompactSection]}>


            {!expensesError && (
              <View style={styles.expenseTotalCard}>
                <Text style={styles.label}>Total gasto na atividade</Text>
                <Text style={styles.expenseTotalValue}>
                  {formatCurrency(totalExpenses)}
                </Text>
              </View>
            )}

            {!!expensesError && (
              <View style={styles.emptyParticipants}>
                <Ionicons name="alert-circle-outline" size={28} color="#EF4444" />
                <Text style={styles.errorText}>{expensesError}</Text>
              </View>
            )}

            {!expensesError && expenses.length === 0 && (
              <View style={styles.emptyParticipants}>
                <Ionicons
                  name="receipt-outline"
                  size={36}
                  color={theme.colors.textSecondary}
                />
                <Text style={styles.emptyTitle}>Nenhuma despesa cadastrada</Text>
                <Text style={styles.emptyText}>
                  Registre o primeiro gasto desta atividade.
                </Text>
              </View>
            )}

            {!expensesError && expenses.length > 0 && (
              <Text style={styles.participantsHint}>
                {Platform.OS === "web"
                  ? "Use ⋯ para editar ou excluir despesas."
                  : "Deslize a despesa para editar ou excluir."}
              </Text>
            )}

            {!expensesError && expenses.map((expense, index) => {
              const payer = participants.find(
                (participant) => participant.id === expense.paid_by_participant_id
              );

              const expenseCard = (
                <View style={[styles.expenseCard, Platform.OS === "web" && styles.webCompactExpenseCard]}>
                  <View style={styles.expenseCardHeader}>
                    <View style={styles.expenseDescriptionContainer}>
                      <Text style={styles.expenseDescription}>
                        {expense.description}
                      </Text>
                      <Text style={styles.expenseMetadata}>
                        {expenseCategoryLabels[expense.category] ?? expense.category}
                        {" · "}{formatDate(expense.expense_date)}
                      </Text>
                    </View>
                    <Text style={styles.expenseAmount}>
                      {formatCurrency(expense.amount)}
                    </Text>
                  </View>
                  <Text style={styles.expenseMetadata}>
                    Pago por: {payer?.name ?? "Participante não identificado"}
                  </Text>
                </View>
              );

              // Web: o valor permanece totalmente visível e o menu não sobrepõe
              // o botão de adicionar nem qualquer outra despesa.
              if (Platform.OS === "web") {
                const isOpen = menuOpenId === `expense:${expense.id}`;
                return (
                  <View key={expense.id} style={styles.webItemWrapper}>
                    <View style={styles.webItemRow}>
                      <View style={styles.webItemContent}>{expenseCard}</View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Opções da despesa ${expense.description}`}
                        accessibilityState={{ expanded: isOpen }}
                        style={styles.webItemOptionsButton}
                        onPress={() => setMenuOpenId(isOpen ? null : `expense:${expense.id}`)}
                      >
                        <Ionicons name="ellipsis-horizontal" size={22} color={theme.colors.text} />
                      </Pressable>
                    </View>
                    {isOpen && (
                      <View style={styles.webInlineActions}>
                        <Pressable
                          accessibilityRole="button"
                          style={styles.webInlineAction}
                          onPress={() => handleEditExpense(expense)}
                        >
                          <Ionicons name="create-outline" size={18} color="#F59E0B" />
                          <Text style={styles.webMenuText}>Editar</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          style={styles.webInlineAction}
                          disabled={!!deletingExpenseId}
                          onPress={() => confirmDeleteExpense(expense)}
                        >
                          <Ionicons name="trash-outline" size={18} color="#EF4444" />
                          <Text style={styles.webMenuText}>Excluir</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              }

              // No Android/iOS, swipe para a direita = Editar;
              // swipe para a esquerda = Excluir.
              return (
                <View key={expense.id} style={styles.participantWrapper}>
                  <Swipeable
                    friction={2}
                    leftThreshold={40}
                    rightThreshold={40}
                    overshootLeft={false}
                    overshootRight={false}
                    containerStyle={styles.swipeContainer}
                    renderLeftActions={() => (
                      <Pressable
                        style={[styles.swipeAction, styles.editAction]}
                        accessibilityRole="button"
                        accessibilityLabel={`Editar ${expense.description}`}
                        onPress={() => handleEditExpense(expense)}
                      >
                        <Ionicons name="create-outline" size={23} color="#FFFFFF" />
                        <Text style={styles.swipeActionText}>Editar</Text>
                      </Pressable>
                    )}
                    renderRightActions={() => (
                      <Pressable
                        style={[styles.swipeAction, styles.deleteAction]}
                        accessibilityRole="button"
                        accessibilityLabel={`Excluir ${expense.description}`}
                        disabled={!!deletingExpenseId}
                        onPress={() => confirmDeleteExpense(expense)}
                      >
                        {deletingExpenseId === expense.id ? (
                          <ActivityIndicator color="#FFFFFF" />
                        ) : (
                          <Ionicons name="trash-outline" size={23} color="#FFFFFF" />
                        )}
                        <Text style={styles.swipeActionText}>Excluir</Text>
                      </Pressable>
                    )}
                  >
                    {expenseCard}
                  </Swipeable>
                </View>
              );
            })}
          </View>

          <Button
            title="+ Nova despesa"
            onPress={() => router.push({
              pathname: "/activity/expenses/create",
              params: { activityId: activity.id },
            })}
          />

              </View>
            )}
          </View>

          <View style={styles.accordionSection}>
            <Pressable
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityState={{ expanded: expandedSection === "split" }}
              accessibilityLabel="Divisão de custos"
              onPress={() => {
                setMenuOpenId(null);
                setExpandedSection((current) => current === "split" ? "" : "split");
              }}
            >
              <Ionicons name="calculator-outline" size={22} color={theme.colors.primary} />
              <Text style={styles.accordionTitle}>Divisão de custos</Text>
              <Ionicons
                name={expandedSection === "split" ? "chevron-up" : "chevron-down"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {expandedSection === "split" && (
              <View style={styles.accordionBody}>
          {/* =================================
              DIVISÃO AUTOMÁTICA DE CUSTOS
              Dados retornados pela API /split
          ================================= */}

          <View style={styles.participantsSection}>


            {!!splitError && (
              <View style={styles.emptyParticipants}>
                <Text style={styles.errorText}>{splitError}</Text>
                <Button
                  title="Tentar novamente"
                  variant="secondary"
                  onPress={() => {
                    if (id) void refreshSplit(id);
                  }}
                />
              </View>
            )}

            {!splitError && split && (
              <>
                {/* Resumo financeiro */}
                <View style={styles.splitSummaryRow}>
                  <View style={styles.splitSummaryCard}>
                    <Text style={styles.label}>Total gasto</Text>
                    <Text style={styles.splitSummaryValue}>
                      {formatCurrency(split.total)}
                    </Text>
                  </View>
                  <View style={styles.splitSummaryCard}>
                    <Text style={styles.label}>Média por pessoa</Text>
                    <Text style={styles.splitSummaryValue}>
                      {formatCurrency(
                        split.participant_count > 0
                          ? split.total / split.participant_count
                          : 0
                      )}
                    </Text>
                  </View>
                </View>

                {split.participant_count === 0 ? (
                  <View style={styles.emptyParticipants}>
                    <Text style={styles.emptyText}>
                      Adicione participantes para dividir os custos.
                    </Text>
                  </View>
                ) : split.expense_count === 0 ? (
                  <View style={styles.emptyParticipants}>
                    <Text style={styles.emptyText}>
                      Cadastre uma despesa para calcular quem paga e quem recebe.
                    </Text>
                  </View>
                ) : (
                  <>
                    {/* Valores de cada participante */}
                    <Text style={styles.splitSubheading}>
                      Saldos dos participantes
                    </Text>
                    {split.balances.map((balance) => {
                      const pending = split.pending_balances?.find(
                        (item) => item.participant_id === balance.participant_id
                      );
                      const pendingValue = pending?.balance ?? balance.balance;
                      return (
                      <View key={balance.participant_id} style={styles.splitPersonCard}>
                        <View style={styles.splitPersonInfo}>
                          <Text style={styles.participantName}>{balance.name}</Text>
                          <Text style={styles.expenseMetadata}>
                            Pagou {formatCurrency(balance.paid)} · Parte {formatCurrency(balance.share)}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.splitBalanceText,
                            {
                              color:
                                pendingValue > 0
                                  ? theme.colors.primary
                                  : pendingValue < 0
                                    ? "#FCA5A5"
                                    : theme.colors.textSecondary,
                            },
                          ]}
                        >
                          {pendingValue > 0
                            ? `Recebe ${formatCurrency(pendingValue)}`
                            : pendingValue < 0
                              ? `Deve ${formatCurrency(Math.abs(pendingValue))}`
                              : "Quitado"}
                        </Text>
                      </View>
                    );
                    })}

                    {/* Sugestões de transferências */}
                    <Text style={styles.splitSubheading}>
                      Transferências sugeridas
                    </Text>
                    {(split.pending_transfers ?? split.transfers).length === 0 ? (
                      <View style={styles.emptyParticipants}>
                        <Text style={styles.emptyText}>
                          Nenhuma transferência necessária.
                        </Text>
                      </View>
                    ) : (
                      (split.pending_transfers ?? split.transfers).map((transfer, index) => (
                        <View
                          key={`${transfer.from_participant_id}-${transfer.to_participant_id}-${index}`}
                          style={styles.splitTransferCard}
                        >
                          <View style={styles.splitPersonInfo}>
                            <Text style={styles.participantName}>
                              {transfer.from_name}
                              {"  →  "}
                              {transfer.to_name}
                            </Text>
                            <Text style={styles.expenseMetadata}>
                              Pagamento sugerido
                            </Text>
                          </View>
                          <Text style={styles.splitTransferAmount}>
                            {formatCurrency(transfer.amount)}
                          </Text>
                        </View>
                      ))
                    )}
                  </>
                )}
                <Text style={styles.splitDisclaimer}>
                  O aplicativo registra acertos informados, mas não realiza transferências bancárias.
                </Text>
              </>
            )}
          </View>

              </View>
            )}
          </View>

          <View style={styles.accordionSection}>
            <Pressable
              style={styles.accordionHeader}
              accessibilityRole="button"
              accessibilityState={{ expanded: expandedSection === "payments" }}
              accessibilityLabel="Pagamentos e acertos"
              onPress={() => {
                setMenuOpenId(null);
                setExpandedSection((current) => current === "payments" ? "" : "payments");
              }}
            >
              <Ionicons name="wallet-outline" size={22} color={theme.colors.primary} />
              <Text style={styles.accordionTitle}>Pagamentos e acertos</Text>
              <View style={styles.countBadge}><Text style={styles.countText}>{settlements.length}</Text></View>
              <Ionicons
                name={expandedSection === "payments" ? "chevron-up" : "chevron-down"}
                size={20}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            {expandedSection === "payments" && (
              <View style={styles.accordionBody}>
          {/* =================================
              PAGAMENTOS E ACERTOS
          ================================= */}

          <View style={styles.participantsSection}>


            {!!split && (
              <View style={styles.paymentSummaryCard}>
                <Text style={styles.label}>Total já acertado</Text>
                <Text style={styles.splitSummaryValue}>
                  {formatCurrency(split.settlements_total ?? 0)}
                </Text>
              </View>
            )}

            <Text style={styles.splitSubheading}>Registrar pagamento</Text>
            <Text style={styles.participantsHint}>
              Escolha uma transferência pendente. O valor pode ser parcial ou integral.
            </Text>

            {(split?.pending_transfers ?? split?.transfers ?? []).length === 0 ? (
              <View style={styles.emptyParticipants}>
                <Text style={styles.emptyText}>Nenhum pagamento pendente nesta atividade.</Text>
              </View>
            ) : (
              (split?.pending_transfers ?? split?.transfers ?? []).map((transfer, index) => {
                const activeSelection =
                  selectedTransfer?.from_participant_id === transfer.from_participant_id &&
                  selectedTransfer?.to_participant_id === transfer.to_participant_id;
                return (
                  <Pressable
                    key={`pay-${transfer.from_participant_id}-${transfer.to_participant_id}-${index}`}
                    disabled={settlementSaving}
                    accessibilityRole="button"
                    onPress={() => startPayment(transfer)}
                    style={[styles.paymentOption, activeSelection && styles.paymentOptionActive]}
                  >
                    <View style={styles.splitPersonInfo}>
                      <Text style={styles.participantName}>
                        {transfer.from_name} → {transfer.to_name}
                      </Text>
                      <Text style={styles.expenseMetadata}>Toque para registrar pagamento</Text>
                    </View>
                    <Text style={styles.splitTransferAmount}>{formatCurrency(transfer.amount)}</Text>
                  </Pressable>
                );
              })
            )}

            {!!selectedTransfer && (
              <View style={styles.paymentForm}>
                <Text style={styles.participantName}>
                  Pagamento: {selectedTransfer.from_name} → {selectedTransfer.to_name}
                </Text>
                <Text style={styles.label}>
                  Valor (máximo {formatCurrency(selectedTransfer.amount)})
                </Text>
                <TextInput
                  style={styles.paymentInput}
                  keyboardType="number-pad"
                  placeholder="0,00"
                  placeholderTextColor={theme.colors.textSecondary}
                  value={settlementAmount}
                  onChangeText={(value) => {
                    setSettlementAmount(maskCurrencyBR(value));
                    setPixCode(""); // QR anterior não pode conservar um valor antigo
                  }}
                  editable={!settlementSaving}
                />
                <Text style={styles.label}>Observação (opcional)</Text>
                <TextInput
                  style={styles.paymentInput}
                  placeholder="Ex.: Acerto via Pix"
                  placeholderTextColor={theme.colors.textSecondary}
                  value={settlementNote}
                  maxLength={500}
                  onChangeText={setSettlementNote}
                  editable={!settlementSaving}
                />
                {/* PIX estático: gerar não registra pagamento nem movimenta dinheiro. */}
                <Button
                  title="Gerar QR Code PIX"
                  variant="secondary"
                  onPress={generatePix}
                  disabled={settlementSaving}
                />
                {!!pixCode && (
                  <View style={styles.pixPanel}>
                    <Text style={styles.participantName}>PIX para {selectedTransfer.to_name}</Text>
                    <Text style={styles.pixValue}>{formatCurrency(parseCurrencyBR(settlementAmount) ?? 0)}</Text>
                    <View style={styles.pixQrBackground}>
                      <QRCode value={pixCode} size={220} backgroundColor="#FFFFFF" color="#000000" ecl="M" />
                    </View>
                    <Text selectable style={styles.pixCodeText}>{pixCode}</Text>
                    <Button title="Copiar PIX Copia e Cola" variant="secondary" onPress={() => void copyPix()} />
                    <Text style={styles.pixWarning}>
                      Confira o nome do destinatário no aplicativo bancário. O QR Code apenas inicia um PIX;
                      depois de pagar, registre o acerto manualmente abaixo.
                    </Text>
                  </View>
                )}
                <Button
                  title={settlementSaving ? "Registrando..." : "Confirmar pagamento"}
                  onPress={() => void registerPayment()}
                  disabled={settlementSaving}
                />
                <Button
                  title="Cancelar"
                  variant="secondary"
                  disabled={settlementSaving}
                  onPress={() => {
                    setSelectedTransfer(null);
                    setPixCode("");
                  }}
                />
              </View>
            )}

            <Text style={styles.splitSubheading}>Histórico de pagamentos</Text>
            {!!settlementsError && <Text style={styles.errorText}>{settlementsError}</Text>}
            {!settlementsError && settlements.length === 0 && (
              <View style={styles.emptyParticipants}>
                <Text style={styles.emptyText}>Nenhum pagamento registrado.</Text>
              </View>
            )}
            {settlements.map((payment) => (
              <View key={payment.id} style={styles.paymentHistoryCard}>
                <View style={styles.splitPersonInfo}>
                  <Text style={styles.participantName}>
                    {payment.from_name} → {payment.to_name}
                  </Text>
                  <Text style={styles.splitTransferAmount}>{formatCurrency(payment.amount)}</Text>
                  <Text style={styles.expenseMetadata}>
                    {new Date(payment.paid_at).toLocaleString("pt-BR")}
                    {payment.note ? ` · ${payment.note}` : ""}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Cancelar pagamento de ${payment.from_name} para ${payment.to_name}`}
                  disabled={settlementDeletingId !== null}
                  onPress={() => confirmRemovePayment(payment)}
                  style={styles.paymentDeleteButton}
                >
                  {settlementDeletingId === payment.id ? (
                    <ActivityIndicator color="#FCA5A5" />
                  ) : (
                    <Ionicons name="trash-outline" size={21} color="#FCA5A5" />
                  )}
                </Pressable>
              </View>
            ))}
          </View>

              </View>
            )}
          </View>

          {/* =================================
              VOLTAR PARA HOME
          ================================= */}

          <Button
            title="Voltar para Home"
            variant="secondary"
            onPress={() => router.replace("/home")}
          />

        </View>
      </ScrollView>
    </GestureHandlerRootView>
  );
}

// ========================================
// 8. ESTILOS
// ========================================

const styles = StyleSheet.create({
  overviewCard: {
    backgroundColor: "#123B2C",
    borderRadius: 14,
    padding: 20,
    gap: 8,
  },
  overviewTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  overviewTotal: {
    color: theme.colors.primary,
    fontSize: 28,
    fontWeight: "bold",
  },
  overviewMeta: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },
  accordionSection: {
    backgroundColor: "#18181F",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#34343E",
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 16,
    minHeight: 58,
  },
  accordionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: "bold",
    flex: 1,
  },
  accordionBody: {
    paddingHorizontal: 14,
    paddingBottom: 16,
    gap: 14,
  },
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
    justifyContent: "center",
    padding: 24,
    paddingVertical: 40,
  },

  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    gap: 24,
  },

  logo: {
    color: theme.colors.primary,
    fontSize: 18,
    fontWeight: "bold",
    letterSpacing: 2,
    textAlign: "center",
  },

  title: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: "bold",
    textAlign: "center",
  },

  // ========================================
  // CARTÃO DA ATIVIDADE
  // ========================================

  card: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 24,
    gap: 12,
  },

  label: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },

  value: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: "600",
  },

  status: {
    color: theme.colors.primary,
    fontSize: 14,
    fontWeight: "bold",
  },

  dateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    marginTop: 12,
  },

  dateColumn: {
    flex: 1,
    minWidth: 100,
    gap: 8,
  },

  // ========================================
  // SEÇÃO DE PARTICIPANTES
  // ========================================

  participantsSection: {
    gap: 14,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },

  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: "bold",
  },

  countBadge: {
    backgroundColor: "#123B2C",
    borderRadius: 20,
    minWidth: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },

  countText: {
    color: theme.colors.primary,
    fontWeight: "bold",
    fontSize: 14,
  },

  // ========================================
  // CARTÃO DO PARTICIPANTE
  // ========================================

  participantCard: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#123B2C",
    alignItems: "center",
    justifyContent: "center",
  },

  avatarText: {
    color: theme.colors.primary,
    fontSize: 20,
    fontWeight: "bold",
  },

  participantInfo: {
    flex: 1,
    gap: 5,
  },

  participantName: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: "bold",
  },

  participantEmail: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },


  // ========================================
  // AÇÕES DOS PARTICIPANTES
  // ========================================

  participantsHint: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  participantWrapper: {
    position: "relative",
    borderRadius: 12,
    // Permite que o menu Web fique acima da listagem.
    zIndex: 1,
  },

  swipeContainer: {
    borderRadius: 12,
    overflow: "hidden",
  },

  swipeAction: {
    width: 88,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  editAction: {
    backgroundColor: "#D97706",
  },

  deleteAction: {
    backgroundColor: "#DC2626",
  },

  swipeActionText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "bold",
  },

  // WEB: ações no fluxo normal do layout (sem position:absolute).
  webItemWrapper: {
    gap: 4,
  },
  webItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  webItemContent: {
    flex: 1,
    minWidth: 0,
  },
  webItemOptionsButton: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: "#25252E",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  webInlineActions: {
    flexDirection: "row",
    gap: 6,
    paddingBottom: 2,
  },
  webInlineAction: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    backgroundColor: "#292932",
    borderWidth: 1,
    borderColor: "#41414B",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  webCompactSection: {
    gap: 8,
  },
  webCompactParticipantCard: {
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  webCompactExpenseCard: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 7,
  },

  menuButton: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#25252E",
    alignItems: "center",
    justifyContent: "center",
  },

  webMenu: {
    position: "absolute",
    top: 48,
    right: 10,
    width: 150,
    backgroundColor: "#292932",
    borderWidth: 1,
    borderColor: "#41414B",
    borderRadius: 10,
    paddingVertical: 5,
    zIndex: 20,
    elevation: 20,
  },

  webMenuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },

  webMenuText: {
    color: "#FFFFFF",
    fontSize: 14,
  },

  menuDivider: {
    height: 1,
    backgroundColor: "#41414B",
  },

  // ========================================
  // DESPESAS
  // ========================================

  expenseTotalCard: {
    backgroundColor: "#123B2C",
    borderRadius: 12,
    padding: 20,
    gap: 8,
  },

  expenseTotalValue: {
    color: theme.colors.primary,
    fontWeight: "bold",
    fontSize: 26,
  },

  expenseCard: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },

  expenseCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },

  expenseDescriptionContainer: {
    flex: 1,
    minWidth: 140,
    gap: 6,
  },

  expenseDescription: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: "bold",
  },

  expenseAmount: {
    color: theme.colors.primary,
    fontSize: 17,
    fontWeight: "bold",
  },

  expenseMetadata: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },

  // ========================================
  // DIVISÃO AUTOMÁTICA DE CUSTOS
  // ========================================

  splitSummaryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },

  splitSummaryCard: {
    flex: 1,
    minWidth: 135,
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },

  splitSummaryValue: {
    color: theme.colors.primary,
    fontSize: 19,
    fontWeight: "bold",
  },

  splitSubheading: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: "bold",
    marginTop: 4,
  },

  splitPersonCard: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },

  splitPersonInfo: {
    flex: 1,
    gap: 5,
  },

  splitBalanceText: {
    fontSize: 14,
    fontWeight: "bold",
  },

  splitTransferCard: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },

  splitTransferAmount: {
    color: theme.colors.primary,
    fontSize: 16,
    fontWeight: "bold",
  },

  splitDisclaimer: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },

  // ========================================
  // PAGAMENTOS
  // ========================================

  paymentSummaryCard: {
    padding: 16,
    backgroundColor: "#123B2C",
    borderRadius: 12,
    gap: 8,
  },
  paymentOption: {
    padding: 16,
    backgroundColor: "#18181F",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#34343E",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  paymentOptionActive: {
    borderColor: theme.colors.primary,
    backgroundColor: "#123B2C",
  },
  pixPanel: {
    gap: 12,
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#32674D",
    backgroundColor: "#14251C",
  },
  pixQrBackground: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
  },
  pixValue: {
    color: theme.colors.primary,
    fontSize: 21,
    fontWeight: "bold",
  },
  pixCodeText: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 18,
    width: "100%",
  },
  pixWarning: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 19,
  },
  paymentForm: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  paymentInput: {
    backgroundColor: "#101015",
    color: theme.colors.text,
    borderColor: "#34343E",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  paymentHistoryCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    gap: 8,
    backgroundColor: "#18181F",
    borderRadius: 12,
  },
  paymentDeleteButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#351B24",
  },

  // ========================================
  // ESTADO VAZIO
  // ========================================

  emptyParticipants: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 28,
    alignItems: "center",
    gap: 12,
  },

  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: "bold",
    textAlign: "center",
  },

  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
  },

  // ========================================
  // MENSAGENS E CARREGAMENTO
  // ========================================

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },

  errorText: {
    color: "#EF4444",
    fontSize: 14,
    textAlign: "center",
  },
});
