
import { useCallback, useEffect, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";

import {
  GestureHandlerRootView,
} from "react-native-gesture-handler";

import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";

import { useFocusEffect, useRouter } from "expo-router";

import { Button } from "../components/ui/Button";
import { theme } from "../styles/theme";

import { authService } from "../services/auth.service";
import { activityService } from "../services/activity.service";
import { setAuthToken } from "../services/api";

import {
  getToken,
  removeToken,
} from "../utils/auth-storage";

import type { User } from "../types/auth";

import type {
  Activity,
  ActivityStatus,
} from "../types/activity";

// ========================================
// 1. FUNÇÕES AUXILIARES
// ========================================

// Formatar data YYYY-MM-DD para DD/MM/YYYY
function formatDate(value: string | null): string {
  if (!value) return "Não informada";

  const [year, month, day] = value.split("-");

  if (!year || !month || !day) return value;

  return `${day}/${month}/${year}`;
}

// Traduzir status da API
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

// Definir cores conforme status
function getStatusColor(status: ActivityStatus): string {
  switch (status) {
    case "active":
      return theme.colors.primary;

    case "completed":
      return "#38BDF8";

    case "cancelled":
      return "#EF4444";

    default:
      return theme.colors.textSecondary;
  }
}

// ========================================
// 2. COMPONENTE PRINCIPAL
// ========================================

export default function Home() {
  const router = useRouter();

  // Usuário autenticado
  const [user, setUser] = useState<User | null>(null);

  // Atividades cadastradas
  const [activities, setActivities] = useState<Activity[]>([]);

  // Controles de carregamento
  const [loading, setLoading] = useState(true);
  const [loadingActivities, setLoadingActivities] =
    useState(false);

  // Controle de exclusão
  const [deletingId, setDeletingId] = useState<string | null>(
    null
  );

  // Menu de ações utilizado na Web
  const [menuOpenId, setMenuOpenId] = useState<string | null>(
    null
  );

  // Mensagens de erro
  const [activitiesError, setActivitiesError] =
    useState("");

  // ========================================
  // 3. VERIFICAR AUTENTICAÇÃO
  // ========================================

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const token = await getToken();

        if (!active) return;

        if (!token) {
          router.replace("/sign-in");
          return;
        }

        // Configurar JWT no Axios
        setAuthToken(token);

        // Consultar usuário autenticado
        const profile = await authService.getProfile();

        if (active) {
          setUser(profile);
        }
      } catch {
        if (active) {
          await removeToken();

          setAuthToken(null);

          router.replace("/sign-in");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [router]);

  // ========================================
  // 4. CONSULTAR ATIVIDADES
  // GET /api/v1/activities
  // ========================================

  const loadActivities = useCallback(async () => {
    setLoadingActivities(true);
    setActivitiesError("");

    try {
      const data = await activityService.getAll();

      setActivities(data);
    } catch {
      setActivitiesError(
        "Não foi possível carregar suas atividades."
      );
    } finally {
      setLoadingActivities(false);
    }
  }, []);

  // ========================================
  // 5. ATUALIZAR QUANDO A HOME RECEBER FOCO
  //
  // Atualiza automaticamente após cadastrar,
  // editar ou retornar à Home.
  // ========================================

  useFocusEffect(
    useCallback(() => {
      if (!user) return;

      let active = true;

      async function refreshActivities() {
        setLoadingActivities(true);
        setActivitiesError("");

        try {
          const data = await activityService.getAll();

          if (active) {
            setActivities(data);
          }
        } catch {
          if (active) {
            setActivitiesError(
              "Não foi possível carregar suas atividades."
            );
          }
        } finally {
          if (active) {
            setLoadingActivities(false);
          }
        }
      }

      refreshActivities();

      return () => {
        active = false;
      };
    }, [user?.id])
  );

  // ========================================
  // 6. ABRIR ATIVIDADE
  //
  // A navegação acontece somente ao tocar
  // no botão "Abrir atividade".
  // ========================================

  function handleDetails(activity: Activity) {
    setMenuOpenId(null);

    router.push({
      pathname: "/activity/[id]",
      params: { id: activity.id },
    });
  }

  // ========================================
  // 7. EDITAR ATIVIDADE
  // ========================================

  function handleEdit(activity: Activity) {
    setMenuOpenId(null);

    router.push({
      pathname: "/activity/edit/[id]",
      params: { id: activity.id },
    });
  }

  // ========================================
  // 8. EXCLUIR ATIVIDADE
  // DELETE /api/v1/activities/:id
  // ========================================

  async function deleteActivity(activity: Activity) {
    if (deletingId) return;

    setDeletingId(activity.id);
    setMenuOpenId(null);

    try {
      await activityService.remove(activity.id);

      // Remover da listagem sem recarregar a página
      setActivities((previous) =>
        previous.filter((item) => item.id !== activity.id)
      );
    } catch {
      const message =
        "Não foi possível excluir a atividade.";

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }
    } finally {
      setDeletingId(null);
    }
  }

  // ========================================
  // 9. CONFIRMAR EXCLUSÃO
  //
  // Android: Alert
  // Web: window.confirm
  // ========================================

  function confirmDelete(activity: Activity) {
    if (deletingId) return;

    const message =
      `Deseja realmente excluir a atividade "${activity.title}"?`;

    if (Platform.OS === "web") {
      const confirmed = window.confirm(message);

      if (confirmed) {
        void deleteActivity(activity);
      }

      return;
    }

    Alert.alert(
      "Excluir atividade",
      message,
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Excluir",
          style: "destructive",
          onPress: () => {
            void deleteActivity(activity);
          },
        },
      ]
    );
  }

  // ========================================
  // 10. SAIR DA CONTA
  // ========================================

  async function handleLogout() {
    try {
      await removeToken();

      setAuthToken(null);
      setUser(null);
      setActivities([]);
      setMenuOpenId(null);

      router.replace("/sign-in");
    } catch {
      const message = "Não foi possível sair da conta.";

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }
    }
  }

  // ========================================
  // 11. CARREGAMENTO INICIAL
  // ========================================

  if (loading || !user) {
    return (
      <View style={styles.container}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />
      </View>
    );
  }

  // ========================================
  // 12. INTERFACE PRINCIPAL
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

          {/* BOAS-VINDAS */}

          <View style={styles.header}>
            <Text style={styles.title}>
              Olá, {user.name}!
            </Text>

            <Text style={styles.subtitle}>
              Organize suas atividades e acompanhe
              suas despesas compartilhadas.
            </Text>
          </View>

          {/* DADOS DO USUÁRIO */}

          <View style={styles.userCard}>
            <Text style={styles.label}>
              Usuário autenticado
            </Text>

            <Text style={styles.value}>
              {user.name}
            </Text>

            <Text style={styles.label}>
              E-mail
            </Text>

            <Text style={styles.value}>
              {user.email}
            </Text>
          </View>

          {/* RELATÓRIO GERAL */}

          <Pressable
            onPress={() => router.push("/report")}
            style={{
              backgroundColor: "#123B2C",
              borderColor: theme.colors.primary,
              borderWidth: 1,
              borderRadius: 12,
              padding: 18,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
            }}
          >
            <Ionicons
              name="bar-chart-outline"
              size={28}
              color={theme.colors.primary}
            />

            <View style={{ flex: 1, gap: 5 }}>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: 17,
                  fontWeight: "bold",
                }}
              >
                Relatório geral
              </Text>

              <Text
                style={{
                  color: theme.colors.textSecondary,
                  fontSize: 12,
                }}
              >
                Atividades, participantes, despesas e pagamentos
              </Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={22}
              color={theme.colors.primary}
            />
          </Pressable>

          {/* TÍTULO DAS ATIVIDADES */}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              Minhas atividades
            </Text>

            {!loadingActivities && !activitiesError && (
              <Text style={styles.count}>
                {activities.length} cadastrada(s)
              </Text>
            )}
          </View>

          {/* ORIENTAÇÕES ATUALIZADAS */}

          <Text style={styles.swipeHint}>
            {Platform.OS === "web"
              ? "Use Abrir atividade para acessar participantes e despesas, ou ⋯ para editar e excluir."
              : "Use Abrir atividade para acessar os detalhes. Deslize o cartão para editar ou excluir."}
          </Text>

          {/* CARREGANDO */}

          {loadingActivities && (
            <View style={styles.feedback}>
              <ActivityIndicator
                size="large"
                color={theme.colors.primary}
              />

              <Text style={styles.feedbackText}>
                Carregando atividades...
              </Text>
            </View>
          )}

          {/* ERRO */}

          {!loadingActivities && !!activitiesError && (
            <View style={styles.feedback}>
              <Text style={styles.errorText}>
                {activitiesError}
              </Text>

              <Button
                title="Tentar novamente"
                variant="secondary"
                onPress={loadActivities}
              />
            </View>
          )}

          {/* LISTA VAZIA */}

          {!loadingActivities &&
            !activitiesError &&
            activities.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>
                  Nenhuma atividade encontrada
                </Text>

                <Text style={styles.emptyText}>
                  Você ainda não possui atividades
                  cadastradas.
                </Text>
              </View>
            )}

          {/* =================================
              LISTAGEM DE ATIVIDADES
          ================================= */}

          {!loadingActivities &&
            !activitiesError &&
            activities.map((activity) => {

              // =================================
              // CARTÃO DA ATIVIDADE
              //
              // O cartão não é mais clicável.
              // Somente o botão "Abrir atividade"
              // realiza a navegação.
              // =================================

              const card = (
                <View style={styles.activityCard}>

                  {/* NOME E STATUS */}

                  <View style={styles.activityHeader}>
                    <Text style={styles.activityTitle}>
                      {activity.title}
                    </Text>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          borderColor: getStatusColor(
                            activity.status
                          ),
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          {
                            color: getStatusColor(
                              activity.status
                            ),
                          },
                        ]}
                      >
                        {getStatusLabel(activity.status)}
                      </Text>
                    </View>
                  </View>

                  {/* DESCRIÇÃO */}

                  {activity.description ? (
                    <Text style={styles.description}>
                      {activity.description}
                    </Text>
                  ) : null}

                  {/* DATAS */}

                  <View style={styles.dateRow}>
                    <View style={styles.dateColumn}>
                      <Text style={styles.dateLabel}>
                        Início
                      </Text>

                      <Text style={styles.dateValue}>
                        {formatDate(activity.start_date)}
                      </Text>
                    </View>

                    <View style={styles.dateColumn}>
                      <Text style={styles.dateLabel}>
                        Término
                      </Text>

                      <Text style={styles.dateValue}>
                        {formatDate(activity.end_date)}
                      </Text>
                    </View>
                  </View>

                  {/* =================================
                      ABRIR ATIVIDADE
                  ================================= */}

                  <View style={styles.cardDivider} />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      `Abrir atividade ${activity.title}`
                    }
                    onPress={() =>
                      handleDetails(activity)
                    }
                    style={({ pressed }) => [
                      styles.openActivityButton,
                      pressed && styles.openActivityPressed,
                    ]}
                  >
                    <Text style={styles.openActivityText}>
                      Abrir atividade
                    </Text>

                    <Ionicons
                      name="chevron-forward"
                      size={20}
                      color={theme.colors.primary}
                    />
                  </Pressable>

                </View>
              );

              // =================================
              // WEB: MENU DE TRÊS PONTOS
              // =================================

              if (Platform.OS === "web") {
                const menuIsOpen =
                  menuOpenId === activity.id;

                return (
                  <View
                    key={activity.id}
                    style={styles.activityWrapper}
                  >
                    {card}

                    {/* BOTÃO DE OPÇÕES */}

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Opções da atividade"
                      onPress={() =>
                        setMenuOpenId(
                          menuIsOpen ? null : activity.id
                        )
                      }
                      style={styles.menuButton}
                    >
                      <Ionicons
                        name="ellipsis-horizontal"
                        size={22}
                        color={theme.colors.text}
                      />
                    </Pressable>

                    {/* MENU EDITAR / EXCLUIR */}

                    {menuIsOpen && (
                      <View style={styles.webMenu}>

                        <Pressable
                          style={styles.webMenuItem}
                          onPress={() =>
                            handleEdit(activity)
                          }
                        >
                          <Ionicons
                            name="create-outline"
                            size={18}
                            color="#F59E0B"
                          />

                          <Text style={styles.webMenuText}>
                            Editar
                          </Text>
                        </Pressable>

                        <View style={styles.menuDivider} />

                        <Pressable
                          style={styles.webMenuItem}
                          disabled={!!deletingId}
                          onPress={() =>
                            confirmDelete(activity)
                          }
                        >
                          <Ionicons
                            name="trash-outline"
                            size={18}
                            color="#EF4444"
                          />

                          <Text style={styles.webMenuText}>
                            Excluir
                          </Text>
                        </Pressable>

                      </View>
                    )}
                  </View>
                );
              }

              // =================================
              // ANDROID / IOS: SWIPE
              //
              // Arrastar para a direita:
              // revela Editar.
              //
              // Arrastar para a esquerda:
              // revela Excluir.
              // =================================

              return (
                <View
                  key={activity.id}
                  style={styles.activityWrapper}
                >
                  <Swipeable
                    friction={2}
                    leftThreshold={40}
                    rightThreshold={40}
                    overshootLeft={false}
                    overshootRight={false}
                    containerStyle={styles.swipeContainer}

                    // EDITAR
                    renderLeftActions={() => (
                      <Pressable
                        style={[
                          styles.swipeAction,
                          styles.editAction,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={
                          `Editar ${activity.title}`
                        }
                        onPress={() =>
                          handleEdit(activity)
                        }
                      >
                        <Ionicons
                          name="create-outline"
                          size={23}
                          color="#FFFFFF"
                        />

                        <Text style={styles.swipeActionText}>
                          Editar
                        </Text>
                      </Pressable>
                    )}

                    // EXCLUIR
                    renderRightActions={() => (
                      <Pressable
                        style={[
                          styles.swipeAction,
                          styles.deleteAction,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={
                          `Excluir ${activity.title}`
                        }
                        disabled={!!deletingId}
                        onPress={() =>
                          confirmDelete(activity)
                        }
                      >
                        {deletingId === activity.id ? (
                          <ActivityIndicator
                            color="#FFFFFF"
                          />
                        ) : (
                          <Ionicons
                            name="trash-outline"
                            size={23}
                            color="#FFFFFF"
                          />
                        )}

                        <Text style={styles.swipeActionText}>
                          Excluir
                        </Text>
                      </Pressable>
                    )}
                  >
                    {card}
                  </Swipeable>
                </View>
              );
            })}

          {/* ATUALIZAR MANUALMENTE */}

          {!loadingActivities && (
            <Button
              title="Atualizar atividades"
              variant="secondary"
              onPress={loadActivities}
            />
          )}

          {/* NOVA ATIVIDADE */}

          <Button
            title="+ Nova atividade"
            onPress={() =>
              router.push("/activity/create")
            }
          />

          {/* LOGOUT */}

          <View style={styles.logoutContainer}>
            <Button
              title="Sair da conta"
              variant="secondary"
              onPress={handleLogout}
            />
          </View>

        </View>
      </ScrollView>
    </GestureHandlerRootView>
  );
}

// ========================================
// 13. ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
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
    gap: 24,
  },

  logo: {
    color: theme.colors.primary,
    fontWeight: "bold",
    letterSpacing: 2,
    fontSize: 18,
    textAlign: "center",
    marginBottom: 12,
  },

  header: {
    gap: 12,
  },

  title: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: "bold",
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 22,
  },

  userCard: {
    backgroundColor: "#18181F",
    padding: 24,
    borderRadius: 12,
    gap: 12,
  },

  label: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },

  value: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: "bold",
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: "bold",
  },

  count: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },

  swipeHint: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: -12,
  },

  // ========================================
  // CARTÕES DAS ATIVIDADES
  // ========================================

  activityWrapper: {
    position: "relative",
    borderRadius: 12,
  },

  activityCard: {
    backgroundColor: "#18181F",
    padding: 20,
    borderRadius: 12,
    gap: 16,
  },

  activityHeader: {
    gap: 12,
    alignItems: "flex-start",
  },

  activityTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: "bold",
    paddingRight: 36,
  },

  description: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },

  statusBadge: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },

  statusText: {
    fontSize: 12,
    fontWeight: "bold",
  },

  dateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
  },

  dateColumn: {
    flex: 1,
    minWidth: 100,
    gap: 6,
  },

  dateLabel: {
    color: theme.colors.textSecondary,
    fontSize: 12,
  },

  dateValue: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: "600",
  },

  // ========================================
  // NOVA AÇÃO: ABRIR ATIVIDADE
  // ========================================

  cardDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginTop: 4,
  },

  openActivityButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
    minHeight: 44,
    paddingVertical: 4,
  },

  openActivityText: {
    color: theme.colors.primary,
    fontSize: 14,
    fontWeight: "bold",
  },

  openActivityPressed: {
    opacity: 0.65,
  },

  // ========================================
  // AÇÕES DE SWIPE - ANDROID
  // ========================================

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

  // ========================================
  // MENU DE AÇÕES - WEB
  // ========================================

  menuButton: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#25252E",
    alignItems: "center",
    justifyContent: "center",
  },

  webMenu: {
    position: "absolute",
    top: 54,
    right: 12,
    width: 160,
    backgroundColor: "#292932",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#41414B",
    paddingVertical: 5,
    zIndex: 10,
    elevation: 10,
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
  // FEEDBACK E LISTA VAZIA
  // ========================================

  feedback: {
    alignItems: "center",
    gap: 16,
    padding: 24,
  },

  feedbackText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },

  errorText: {
    color: "#EF4444",
    fontSize: 14,
    textAlign: "center",
  },

  emptyCard: {
    backgroundColor: "#18181F",
    borderRadius: 12,
    padding: 32,
    alignItems: "center",
    gap: 12,
  },

  emptyTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: "bold",
    textAlign: "center",
  },

  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    textAlign: "center",
  },

  logoutContainer: {
    marginTop: 16,
  },
});
