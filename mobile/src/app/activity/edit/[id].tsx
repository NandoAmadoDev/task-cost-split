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
  View,
} from "react-native";

import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { theme } from "../../../styles/theme";

import { activityService } from "../../../services/activity.service";
import { setAuthToken } from "../../../services/api";
import { getToken } from "../../../utils/auth-storage";
import {
  isValidDateBR,
  isValidDateRangeBR,
  dateBRToISO,
  dateISOToBR,
  maskDateBR,
} from "../../../utils/date-br";

import type {
  Activity,
  ActivityStatus,
} from "../../../types/activity";

// ========================================
// STATUS DISPONÍVEIS
// ========================================

const STATUS_OPTIONS: {
  value: ActivityStatus;
  label: string;
}[] = [
  { value: "active", label: "Em andamento" },
  { value: "completed", label: "Concluída" },
  { value: "cancelled", label: "Cancelada" },
];

// ========================================
// DATAS BRASILEIRAS
// A validação e a conversão estão em utils/date-br.ts
// ========================================
// TELA DE EDIÇÃO DA ATIVIDADE
// ========================================

export default function EditActivity() {
  const router = useRouter();

  // ID da atividade recebido pela URL
  const { id } = useLocalSearchParams<{ id: string }>();

  // Dados do formulário
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [status, setStatus] =
    useState<ActivityStatus>("active");

  // Controle de carregamento
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Erros
  const [loadError, setLoadError] = useState("");

  const [errors, setErrors] = useState({
    title: "",
    startDate: "",
    endDate: "",
  });

  // ========================================
  // 1. CONSULTAR ATIVIDADE
  //
  // Busca a atividade na API e preenche
  // automaticamente o formulário.
  // ========================================

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadActivity() {
        setLoading(true);
        setLoadError("");

        try {
          const token = await getToken();

          if (!active) return;

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          setAuthToken(token);

          if (!id || typeof id !== "string") {
            throw new Error("ID inválido.");
          }

          const activity: Activity =
            await activityService.getById(id);

          if (!active) return;

          // Preencher campos com os dados existentes
          setTitle(activity.title);
          setDescription(activity.description || "");
          setStartDate(dateISOToBR(activity.start_date));
          setEndDate(dateISOToBR(activity.end_date));
          setStatus(activity.status);

        } catch {
          if (active) {
            setLoadError(
              "Não foi possível carregar a atividade."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadActivity();

      return () => {
        active = false;
      };
    }, [id, router])
  );

  // ========================================
  // 2. VALIDAR E SALVAR ALTERAÇÕES
  //
  // Salva os dados no PostgreSQL através
  // da API e retorna diretamente à Home.
  // ========================================

  async function handleSave() {
    if (saving) return;

    const newErrors = {
      title: "",
      startDate: "",
      endDate: "",
    };

    // Validar nome
    if (title.trim().length < 2) {
      newErrors.title = "Informe pelo menos 2 caracteres.";
    } else if (title.trim().length > 150) {
      newErrors.title = "Máximo de 150 caracteres.";
    }

    // Validar datas reais no formato brasileiro (DD/MM/AAAA)
    if (startDate && !isValidDateBR(startDate)) {
      newErrors.startDate = "Data inválida. Utilize DD/MM/AAAA.";
    }

    if (endDate && !isValidDateBR(endDate)) {
      newErrors.endDate = "Data inválida. Utilize DD/MM/AAAA.";
    }

    // Término não pode ser anterior ao início
    if (
      startDate &&
      endDate &&
      isValidDateBR(startDate) &&
      isValidDateBR(endDate) &&
      !isValidDateRangeBR(startDate, endDate)
    ) {
      newErrors.endDate =
        "O término não pode ser anterior ao início.";
    }

    setErrors(newErrors);

    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    if (!id || typeof id !== "string") {
      return;
    }

    setSaving(true);

    try {
      // Atualizar atividade no PostgreSQL
      await activityService.update(id, {
        title: title.trim(),
        description: description.trim() || null,
        // A API continua recebendo YYYY-MM-DD
        start_date: dateBRToISO(startDate),
        end_date: dateBRToISO(endDate),
        status,
      });

      // ========================================
      // SALVAMENTO CONCLUÍDO
      //
      // Após a API confirmar a gravação,
      // retornar diretamente à Home.
      // A Home atualizará a listagem.
      // ========================================

      router.replace("/home");

    } catch (error: unknown) {
      let message = "Não foi possível salvar as alterações.";

      if (axios.isAxiosError(error)) {
        if (!error.response) {
          message = "Não foi possível conectar à API.";
        } else if (error.response.status === 401) {
          message = "Sua sessão expirou. Entre novamente.";
        } else {
          message =
            error.response.data?.message ||
            "Erro ao atualizar atividade.";
        }
      }

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }

    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // 3. CANCELAR EDIÇÃO
  //
  // Retorna diretamente para a Home
  // sem salvar nenhuma alteração.
  // ========================================

  function handleCancel() {
    if (saving) return;

    router.replace("/home");
  }

  // ========================================
  // 4. CARREGAMENTO INICIAL
  // ========================================

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />
      </View>
    );
  }

  // ========================================
  // 5. ERRO AO CARREGAR
  // ========================================

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {loadError}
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
  // 6. FORMULÁRIO
  // ========================================

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.formContainer}>

          {/* LOGO */}

          <Text style={styles.logo}>
            ◆ TASK COST SPLIT
          </Text>

          {/* TÍTULO */}

          <Text style={styles.title}>
            Editar atividade
          </Text>

          <Text style={styles.subtitle}>
            Atualize as informações da sua atividade.
          </Text>

          {/* CAMPOS */}

          <View style={styles.form}>

            <Input
              label="Nome da atividade"
              icon="create-outline"
              placeholder="Nome da atividade"
              value={title}
              onChangeText={setTitle}
              error={errors.title}
              editable={!saving}
            />

            <Input
              label="Descrição"
              icon="document-text-outline"
              placeholder="Descrição da atividade"
              value={description}
              onChangeText={setDescription}
              editable={!saving}
            />

            <Text style={styles.helper}>
              Informe as datas no formato DD/MM/AAAA.
              Os campos podem ficar vazios.
            </Text>

            <Input
              label="Data de início"
              icon="calendar-outline"
              placeholder="DD/MM/AAAA"
              value={startDate}
              onChangeText={(value) => setStartDate(maskDateBR(value))}
              error={errors.startDate}
              editable={!saving}
              keyboardType="number-pad"
              maxLength={10}
            />

            <Input
              label="Data de término"
              icon="calendar-outline"
              placeholder="DD/MM/AAAA"
              value={endDate}
              onChangeText={(value) => setEndDate(maskDateBR(value))}
              error={errors.endDate}
              editable={!saving}
              keyboardType="number-pad"
              maxLength={10}
            />

            {/* SELEÇÃO DE STATUS */}

            <Text style={styles.fieldLabel}>
              Status da atividade
            </Text>

            <View style={styles.statusContainer}>
              {STATUS_OPTIONS.map((option) => {
                const selected = status === option.value;

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setStatus(option.value)}
                    disabled={saving}
                    accessibilityRole="radio"
                    accessibilityState={{
                      selected,
                      disabled: saving,
                    }}
                    style={[
                      styles.statusOption,
                      selected && styles.statusSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusOptionText,
                        selected && styles.statusSelectedText,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* SALVAR */}

            {saving ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
                  color={theme.colors.primary}
                />

                <Text style={styles.loadingText}>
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
              onPress={handleCancel}
            />

          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ========================================
// 7. ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 24,
  },

  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 40,
  },

  formContainer: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },

  logo: {
    color: theme.colors.primary,
    fontSize: 18,
    fontWeight: "bold",
    letterSpacing: 2,
    textAlign: "center",
    marginBottom: 36,
  },

  title: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: "bold",
    textAlign: "center",
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
    marginTop: 12,
  },

  form: {
    marginTop: 32,
    gap: 16,
  },

  helper: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  fieldLabel: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: "500",
  },

  statusContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  statusOption: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: "#18181F",
  },

  statusSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: "#123B2C",
  },

  statusOptionText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: "500",
  },

  statusSelectedText: {
    color: theme.colors.primary,
    fontWeight: "bold",
  },

  loadingContainer: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
  },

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
