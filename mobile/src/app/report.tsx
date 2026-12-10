import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { theme } from "../styles/theme";
import { activityService } from "../services/activity.service";
import { participantService } from "../services/participant.service";
import { expenseService, type Expense } from "../services/expense.service";
import { settlementService, type Settlement } from "../services/settlement.service";
import { setAuthToken } from "../services/api";
import { getToken } from "../utils/auth-storage";
import type { Activity } from "../types/activity";
import type { Participant } from "../types/participant";

type ReportData = {
  activity: Activity;
  participants: Participant[];
  expenses: Expense[];
  payments: Settlement[];
};

type Period = "all" | "30" | "90" | "custom";
type PersonOption = { key: string; name: string; email: string | null };
type ExpenseRow = Expense & { activityTitle: string; activityId: string };
type PaymentRow = Settlement & { activityTitle: string; activityId: string };

// CSV compatível com Excel pt-BR: separador ; e proteção contra fórmulas.
function csvCell(value: string | number | null | undefined): string {
  const input = String(value ?? "");
  const protectedValue = /^[\t\r\n ]*[=+@-]/.test(input) ? `\'${input}` : input;
  return `"${protectedValue.replace(/"/g, '""')}"`;
}

function csvLine(values: Array<string | number | null | undefined>): string {
  return values.map(csvCell).join(";");
}

function csvMoney(value: number | string): string {
  return (Number(value) || 0).toFixed(2).replace(".", ",");
}

function reportFileName(): string {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `task-cost-split-relatorio-${date}.csv`;
}

function money(value: number | string): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value) || 0);
}

function dateKey(value: string): string {
  // API retorna datas ISO; usa somente o dia para evitar deslocamentos de fuso.
  return value.slice(0, 10);
}

function formatDate(value: string): string {
  const [year, month, day] = dateKey(value).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function parseBrazilianDate(input: string): string | null {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(input)) return null;
  const [day, month, year] = input.split("/").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;
  return `${year.toString().padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function currentDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateInRange(value: string, period: Period, start: string, end: string): boolean {
  const day = dateKey(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  if (period === "all") return true;
  if (period === "custom") return (!start || day >= start) && (!end || day <= end);

  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (Number(period) - 1));
  const from = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
  return day >= from && day <= currentDateKey();
}

function personKey(person: Participant): string {
  // Sem identificador global, e-mail é a identificação mais segura disponível.
  const email = person.email?.trim().toLowerCase();
  return email ? `email:${email}` : `name:${person.name.trim().toLowerCase()}`;
}

function involvedIds(expense: Expense, all: Participant[]): string[] {
  return expense.participant_ids === null || expense.participant_ids === undefined
    ? all.map((person) => person.id)
    : expense.participant_ids;
}

export default function ReportScreen() {
  const router = useRouter();
  const [data, setData] = useState<ReportData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activityId, setActivityId] = useState("all");
  const [personFilter, setPersonFilter] = useState("all");
  const [period, setPeriod] = useState<Period>("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  const startISO = startDate.trim() ? parseBrazilianDate(startDate.trim()) : "";
  const endISO = endDate.trim() ? parseBrazilianDate(endDate.trim()) : "";
  const invalidDates = period === "custom" && (
    (startDate.trim() !== "" && startISO === null) ||
    (endDate.trim() !== "" && endISO === null) ||
    (!!startISO && !!endISO && startISO > endISO)
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) {
        router.replace("/sign-in");
        return;
      }
      setAuthToken(token);
      const activities = await activityService.getAll();
      const result = await Promise.all(
        activities.map(async (activity): Promise<ReportData> => {
          const [participants, expenses, payments] = await Promise.all([
            participantService.getAll(activity.id),
            expenseService.getAll(activity.id),
            settlementService.getAll(activity.id),
          ]);
          return { activity, participants, expenses, payments };
        })
      );
      setData(result);
    } catch {
      setError("Não foi possível carregar o relatório.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const peopleOptions = useMemo(() => {
    const options = new Map<string, PersonOption>();
    for (const row of data) {
      if (activityId !== "all" && row.activity.id !== activityId) continue;
      for (const expense of row.expenses) {
        const ids = involvedIds(expense, row.participants);
        if (ids.length < 2) continue;
        for (const participant of row.participants) {
          if (!ids.includes(participant.id)) continue;
          const key = personKey(participant);
          if (!options.has(key)) options.set(key, {
            key, name: participant.name, email: participant.email,
          });
        }
      }
    }
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [data, activityId]);

  const report = useMemo(() => {
    const selected = data.filter((row) => activityId === "all" || row.activity.id === activityId);
    const term = search.trim().toLowerCase();
    const expenseRows: ExpenseRow[] = [];
    const paymentRows: PaymentRow[] = [];
    const people = new Map<string, {
      key: string; name: string; email: string | null;
      activities: Set<string>; expenseCount: number;
    }>();
    const activitySummaries: Array<{
      id: string; title: string; expenseCount: number;
      expensesTotal: number; paymentCount: number; paymentsTotal: number;
    }> = [];

    for (const row of selected) {
      const idsForPerson = row.participants
        .filter((p) => personKey(p) === personFilter)
        .map((p) => p.id);
      const eligibleExpense = row.expenses.filter((expense) => {
        if (!dateInRange(expense.expense_date, period, startISO || "", endISO || "")) return false;
        if (personFilter === "all") return true;
        return idsForPerson.includes(expense.paid_by_participant_id) ||
          involvedIds(expense, row.participants).some((id) => idsForPerson.includes(id));
      });
      const eligiblePayments = row.payments.filter((payment) => {
        if (!dateInRange(payment.paid_at, period, startISO || "", endISO || "")) return false;
        if (personFilter === "all") return true;
        return idsForPerson.includes(payment.from_participant_id) ||
          idsForPerson.includes(payment.to_participant_id);
      });

      for (const expense of eligibleExpense) {
        expenseRows.push({ ...expense, activityTitle: row.activity.title, activityId: row.activity.id });
        const involved = involvedIds(expense, row.participants);
        if (involved.length < 2) continue;
        for (const participant of row.participants) {
          if (!involved.includes(participant.id)) continue;
          const key = personKey(participant);
          if (personFilter !== "all" && personFilter !== key) continue;
          const previous = people.get(key);
          if (previous) {
            previous.activities.add(row.activity.title);
            previous.expenseCount++;
          } else {
            people.set(key, {
              key, name: participant.name, email: participant.email,
              activities: new Set([row.activity.title]), expenseCount: 1,
            });
          }
        }
      }
      for (const payment of eligiblePayments) {
        paymentRows.push({ ...payment, activityTitle: row.activity.title, activityId: row.activity.id });
      }
      activitySummaries.push({
        id: row.activity.id,
        title: row.activity.title,
        expenseCount: eligibleExpense.length,
        expensesTotal: eligibleExpense.reduce((sum, e) => sum + Number(e.amount), 0),
        paymentCount: eligiblePayments.length,
        paymentsTotal: eligiblePayments.reduce((sum, p) => sum + Number(p.amount), 0),
      });
    }

    const participants = [...people.values()]
      .map((p) => ({ ...p, activities: [...p.activities] }))
      .filter((p) => !term || [p.name, p.email || "", ...p.activities]
        .join(" ").toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const payments = paymentRows
      .filter((p) => !term || [p.from_name, p.to_name, p.activityTitle, p.note || ""]
        .join(" ").toLowerCase().includes(term))
      .sort((a, b) => b.paid_at.localeCompare(a.paid_at));

    return {
      participants, payments,
      expenses: expenseRows.filter((expense) =>
        !term || [expense.description, expense.activityTitle, expense.category]
          .join(" ").toLowerCase().includes(term)
      ),
      activitySummaries: activitySummaries.filter((a) =>
        !term || a.title.toLowerCase().includes(term)
      ),
      activitiesCount: selected.length,
      totalExpenses: expenseRows.reduce((sum, e) => sum + Number(e.amount), 0),
      totalPayments: paymentRows.reduce((sum, p) => sum + Number(p.amount), 0),
    };
  }, [data, activityId, personFilter, period, startISO, endISO, search]);

  async function exportCsv() {
    if (exporting || loading || invalidDates) return;
    setExporting(true);

    try {
      const rows: string[] = [
        csvLine(["TASK COST SPLIT - RELATÓRIO GERAL"]),
        csvLine(["Período", period === "custom"
          ? `${startDate || "Início"} a ${endDate || "Hoje"}`
          : period === "all" ? "Todas as datas" : `Últimos ${period} dias`]),
        csvLine(["Atividade selecionada", activityId === "all" ? "Todas" : data.find((r) => r.activity.id === activityId)?.activity.title || ""]),
        csvLine(["Participante selecionado", personFilter === "all" ? "Todos" : peopleOptions.find((p) => p.key === personFilter)?.name || ""]),
        csvLine(["Busca", search]),
        "",
        csvLine(["RESUMO POR ATIVIDADE"]),
        csvLine(["Atividade", "Qtde despesas", "Total despesas (R$)", "Qtde pagamentos", "Total pagamentos (R$)"]),
      ];

      for (const item of report.activitySummaries) {
        rows.push(csvLine([item.title, item.expenseCount, csvMoney(item.expensesTotal), item.paymentCount, csvMoney(item.paymentsTotal)]));
      }

      rows.push("", csvLine(["PARTICIPANTES ANTERIORES"]));
      rows.push(csvLine(["Nome", "E-mail", "Despesas compartilhadas", "Atividades"]));
      for (const person of report.participants) {
        rows.push(csvLine([person.name, person.email || "", person.expenseCount, person.activities.join(" | ")]));
      }

      rows.push("", csvLine(["DESPESAS"]));
      rows.push(csvLine(["Atividade", "Descrição", "Categoria", "Data", "Valor (R$)"]));
      for (const expense of report.expenses) {
        rows.push(csvLine([expense.activityTitle, expense.description, expense.category, formatDate(expense.expense_date), csvMoney(expense.amount)]));
      }

      rows.push("", csvLine(["HISTÓRICO DE PAGAMENTOS"]));
      rows.push(csvLine(["Atividade", "De", "Para", "Data", "Valor (R$)", "Observação"]));
      for (const payment of report.payments) {
        rows.push(csvLine([payment.activityTitle, payment.from_name, payment.to_name, formatDate(payment.paid_at), csvMoney(payment.amount), payment.note || ""]));
      }

      const csv = "\uFEFF" + rows.join("\r\n") + "\r\n";
      const filename = reportFileName();

      if (Platform.OS === "web") {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        // As dependências são carregadas somente na plataforma nativa.
        const [{ File, Paths }, Sharing] = await Promise.all([
          import("expo-file-system"),
          import("expo-sharing"),
        ]);
        const file = new File(Paths.cache, filename);
        await file.write(csv);
        if (!(await Sharing.isAvailableAsync())) {
          Alert.alert("Arquivo gerado", "O compartilhamento não está disponível neste dispositivo.");
          return;
        }
        await Sharing.shareAsync(file.uri, {
          mimeType: "text/csv",
          dialogTitle: "Compartilhar relatório CSV",
          UTI: "public.comma-separated-values-text",
        });
      }
    } catch (cause) {
      const message = "Não foi possível exportar o relatório. Tente novamente.";
      if (Platform.OS === "web") window.alert(message);
      else Alert.alert("Erro na exportação", message);
      console.warn("Erro exportando relatório:", cause);
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Pressable style={styles.back} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        <Text style={styles.backText}>Voltar</Text>
      </Pressable>
      <Text style={styles.logo}>◆ TASK COST SPLIT</Text>
      <Text style={styles.title}>Relatório geral</Text>
      <Text style={styles.subtitle}>Atividades, participantes, despesas e histórico de pagamentos.</Text>

      {loading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} />
      ) : error ? (
        <View style={styles.card}>
          <Text style={styles.error}>{error}</Text>
          <Pressable style={styles.primaryButton} onPress={() => void load()}>
            <Text style={styles.buttonText}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Filtros</Text>
            <Text style={styles.label}>Atividade</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.chips}>
                <FilterChip label="Todas" active={activityId === "all"} onPress={() => { setActivityId("all"); setPersonFilter("all"); }} />
                {data.map((row) => (
                  <FilterChip key={row.activity.id} label={row.activity.title}
                    active={activityId === row.activity.id}
                    onPress={() => { setActivityId(row.activity.id); setPersonFilter("all"); }} />
                ))}
              </View>
            </ScrollView>

            <Text style={styles.label}>Participante que já dividiu despesas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.chips}>
                <FilterChip label="Todos" active={personFilter === "all"} onPress={() => setPersonFilter("all")} />
                {peopleOptions.map((person) => (
                  <FilterChip key={person.key} label={person.name}
                    active={personFilter === person.key} onPress={() => setPersonFilter(person.key)} />
                ))}
              </View>
            </ScrollView>

            <Text style={styles.label}>Período</Text>
            <View style={styles.chips}>
              {([
                ["all", "Tudo"], ["30", "30 dias"], ["90", "90 dias"], ["custom", "Personalizado"],
              ] as const).map(([value, label]) => (
                <FilterChip key={value} label={label} active={period === value} onPress={() => setPeriod(value)} />
              ))}
            </View>

            {period === "custom" && (
              <View style={styles.dateRow}>
                <View style={styles.dateField}>
                  <Text style={styles.label}>Data inicial</Text>
                  <TextInput style={styles.input} keyboardType="numbers-and-punctuation"
                    value={startDate} onChangeText={setStartDate} maxLength={10}
                    placeholder="DD/MM/AAAA" placeholderTextColor={theme.colors.textSecondary} />
                </View>
                <View style={styles.dateField}>
                  <Text style={styles.label}>Data final</Text>
                  <TextInput style={styles.input} keyboardType="numbers-and-punctuation"
                    value={endDate} onChangeText={setEndDate} maxLength={10}
                    placeholder="DD/MM/AAAA" placeholderTextColor={theme.colors.textSecondary} />
                </View>
              </View>
            )}
            {invalidDates && (
              <Text style={styles.error}>Informe datas válidas em DD/MM/AAAA e mantenha a data inicial anterior à final.</Text>
            )}
            <Text style={styles.label}>Buscar por nome ou atividade</Text>
            <TextInput style={styles.input} placeholder="Digite para pesquisar..."
              placeholderTextColor={theme.colors.textSecondary} value={search} onChangeText={setSearch} />
          </View>

          {!invalidDates && (
            <>
              <View style={styles.summaryGrid}>
                <SummaryCard label="Atividades selecionadas" value={String(report.activitiesCount)} />
                <SummaryCard label="Participantes encontrados" value={String(report.participants.length)} />
                <SummaryCard label="Despesas filtradas" value={money(report.totalExpenses)} />
                <SummaryCard label="Pagamentos filtrados" value={money(report.totalPayments)} />
              </View>

              <Text style={styles.sectionTitle}>Resumo por atividade</Text>
              {report.activitySummaries.length === 0 ? (
                <Empty text="Nenhuma atividade encontrada." />
              ) : report.activitySummaries.map((item) => (
                <View key={item.id} style={styles.card}>
                  <Text style={styles.personName}>{item.title}</Text>
                  <View style={styles.rowBetween}>
                    <Text style={styles.muted}>Despesas ({item.expenseCount})</Text>
                    <Text style={styles.amount}>{money(item.expensesTotal)}</Text>
                  </View>
                  <View style={styles.rowBetween}>
                    <Text style={styles.muted}>Pagamentos registrados ({item.paymentCount})</Text>
                    <Text style={styles.amount}>{money(item.paymentsTotal)}</Text>
                  </View>
                  <Text style={styles.muted}>Valores do período e participante selecionados. Pagamentos não devem ser subtraídos do total de despesas.</Text>
                </View>
              ))}

              <Text style={styles.sectionTitle}>Participantes anteriores</Text>
              {report.participants.length === 0 ? (
                <Empty text="Nenhum participante com despesas compartilhadas neste filtro." />
              ) : report.participants.map((person) => (
                <View key={person.key} style={styles.card}>
                  <View style={styles.personRow}>
                    <Ionicons name="person-circle-outline" size={30} color={theme.colors.primary} />
                    <View style={styles.flex}>
                      <Text style={styles.personName}>{person.name}</Text>
                      <Text style={styles.muted}>{person.email || "E-mail não informado"}</Text>
                    </View>
                  </View>
                  <Text style={styles.muted}>{person.expenseCount} despesa(s) compartilhada(s)</Text>
                  <Text style={styles.muted}>Atividades: {person.activities.join(", ")}</Text>
                </View>
              ))}

              <Text style={styles.sectionTitle}>Histórico de pagamentos</Text>
              {report.payments.length === 0 ? <Empty text="Nenhum pagamento encontrado." /> :
                report.payments.map((payment) => (
                  <View key={payment.id} style={styles.card}>
                    <Text style={styles.personName}>{payment.from_name} → {payment.to_name}</Text>
                    <Text style={styles.amount}>{money(payment.amount)}</Text>
                    <Text style={styles.muted}>{payment.activityTitle} · {formatDate(payment.paid_at)}</Text>
                    {!!payment.note && <Text style={styles.muted}>{payment.note}</Text>}
                  </View>
                ))}
              <Pressable style={styles.primaryButton} disabled={exporting}
                onPress={() => void exportCsv()}>
                <Text style={styles.buttonText}>{exporting ? "Preparando CSV..." : "Exportar relatório (CSV / Excel)"}</Text>
              </Pressable>
              <Text style={styles.muted}>A exportação respeita os filtros de atividade, participante, período e busca. No Android, escolha onde salvar ou compartilhar.</Text>
              <Text style={styles.muted}>Os pagamentos são registros de acerto; não representam transferências bancárias automáticas.</Text>
              <Pressable style={styles.primaryButton} onPress={() => void load()}>
                <Text style={styles.buttonText}>Atualizar relatório</Text>
              </Pressable>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}
function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryCard}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}
function Empty({ text }: { text: string }) {
  return <View style={styles.card}><Text style={styles.muted}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { width: "100%", maxWidth: 700, alignSelf: "center", padding: 20, paddingBottom: 50, gap: 16 },
  back: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  backText: { color: theme.colors.text, fontSize: 15 },
  logo: { color: theme.colors.primary, fontWeight: "bold", letterSpacing: 2, textAlign: "center" },
  title: { color: theme.colors.text, fontSize: 26, fontWeight: "bold" },
  subtitle: { color: theme.colors.textSecondary, lineHeight: 21, fontSize: 14 },
  card: { padding: 16, borderRadius: 12, backgroundColor: theme.colors.surface, gap: 12 },
  sectionTitle: { color: theme.colors.text, fontSize: 19, fontWeight: "bold", marginTop: 8 },
  label: { color: theme.colors.textSecondary, fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: theme.colors.borderLight, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 },
  chipActive: { backgroundColor: "#123B2C", borderColor: theme.colors.primary },
  chipText: { color: theme.colors.textSecondary, fontSize: 12 },
  chipTextActive: { color: theme.colors.primary, fontWeight: "bold" },
  input: { backgroundColor: "#101015", color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.borderLight, padding: 12, borderRadius: 10, fontSize: 15 },
  dateRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  dateField: { flex: 1, minWidth: 140, gap: 6 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: { backgroundColor: theme.colors.surface, borderRadius: 12, padding: 15, width: "48%", minWidth: 140, flexGrow: 1, gap: 8 },
  summaryValue: { color: theme.colors.primary, fontWeight: "bold", fontSize: 19 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },
  flex: { flex: 1 },
  personName: { color: theme.colors.text, fontWeight: "bold", fontSize: 15 },
  muted: { color: theme.colors.textSecondary, fontSize: 12, lineHeight: 19 },
  amount: { color: theme.colors.primary, fontSize: 16, fontWeight: "bold" },
  primaryButton: { backgroundColor: theme.colors.primary, padding: 15, borderRadius: 10, alignItems: "center" },
  buttonText: { color: "#FFFFFF", fontWeight: "bold" },
  error: { color: theme.colors.danger, fontSize: 13 },
});
