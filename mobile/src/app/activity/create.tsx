import { useState } from "react";
import axios from "axios";

import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useRouter } from "expo-router";

import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { theme } from "../../styles/theme";

import { activityService } from "../../services/activity.service";
import { getToken } from "../../utils/auth-storage";
import { setAuthToken } from "../../services/api";

import {
  isValidDateBR,
  isValidDateRangeBR,
  dateBRToISO,
  maskDateBR,
} from "../../utils/date-br";

// ========================================
// NOVA ATIVIDADE
// ========================================

export default function CreateActivity() {
  const router = useRouter();

  // Campos do formulário
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Estado de gravação
  const [saving, setSaving] = useState(false);

  // Erros de validação
  const [errors, setErrors] = useState({
    title: "",
    startDate: "",
    endDate: "",
  });

  // ========================================
  // 1. CANCELAR CADASTRO
  // ========================================

  function handleCancel() {
    if (saving) return;

    router.replace("/home");
  }

  // ========================================
  // 2. VALIDAR E CRIAR ATIVIDADE
  // ========================================

  async function handleCreate() {
    if (saving) return;

    const normalizedTitle = title.trim();

    const newErrors = {
      title: "",
      startDate: "",
      endDate: "",
    };

    // Validar título
    if (normalizedTitle.length < 2) {
      newErrors.title =
        "Informe pelo menos 2 caracteres.";
    } else if (normalizedTitle.length > 150) {
      newErrors.title =
        "Máximo de 150 caracteres.";
    }

    // ========================================
    // VALIDAR DATA DE INÍCIO
    // ========================================

    if (startDate && !isValidDateBR(startDate)) {
      newErrors.startDate =
        "Data inválida. Utilize DD/MM/AAAA.";
    }

    // ========================================
    // VALIDAR DATA DE TÉRMINO
    // ========================================

    if (endDate && !isValidDateBR(endDate)) {
      newErrors.endDate =
        "Data inválida. Utilize DD/MM/AAAA.";
    }

    // ========================================
    // VALIDAR INTERVALO
    // ========================================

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

    setSaving(true);

    try {
      // Recuperar token de autenticação
      const token = await getToken();

      if (!token) {
        router.replace("/sign-in");
        return;
      }

      setAuthToken(token);

      // ========================================
      // ENVIAR PARA API
      //
      // Converter DD/MM/AAAA para YYYY-MM-DD
      // antes de enviar os dados.
      // ========================================

      await activityService.create({
        title: normalizedTitle,
        description: description.trim() || null,
        start_date: dateBRToISO(startDate),
        end_date: dateBRToISO(endDate),
        status: "active",
      });

      // ========================================
      // CADASTRO CONCLUÍDO
      //
      // Voltar para Home.
      // A listagem será atualizada.
      // ========================================

      router.replace("/home");

    } catch (error: unknown) {
      let message =
        "Não foi possível cadastrar a atividade.";

      if (axios.isAxiosError(error)) {
        const apiMessage = error.response?.data?.message;

        if (!error.response) {
          message = "Não foi possível conectar à API.";
        } else if (error.response.status === 401) {
          message =
            "Sua sessão expirou. Entre novamente.";
        } else if (
          typeof apiMessage === "string"
        ) {
          message = apiMessage;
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
  // 3. INTERFACE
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

          {/* LOGO */}

          <Text style={styles.logo}>
            ◆ TASK COST SPLIT
          </Text>

          {/* TÍTULO */}

          <Text style={styles.title}>
            Nova atividade
          </Text>

          <Text style={styles.subtitle}>
            Organize uma atividade e, depois,
            adicione participantes e despesas.
          </Text>

          {/* FORMULÁRIO */}

          <View style={styles.form}>

            {/* NOME */}

            <Input
              label="Nome da atividade"
              icon="create-outline"
              placeholder="Ex.: Viagem para a praia"
              value={title}
              onChangeText={setTitle}
              error={errors.title}
              editable={!saving}
              maxLength={150}
            />

            {/* DESCRIÇÃO */}

            <Input
              label="Descrição"
              icon="document-text-outline"
              placeholder="Descrição da atividade"
              value={description}
              onChangeText={setDescription}
              editable={!saving}
            />

            {/* ORIENTAÇÃO DAS DATAS */}

            <Text style={styles.helper}>
              Informe as datas no formato DD/MM/AAAA.
              Você pode deixar os campos vazios.
            </Text>

            {/* DATA DE INÍCIO */}

            <Input
              label="Data de início"
              icon="calendar-outline"
              placeholder="DD/MM/AAAA"
              value={startDate}
              onChangeText={(value: string) => {
                setStartDate(maskDateBR(value));

                if (errors.startDate) {
                  setErrors((previous) => ({
                    ...previous,
                    startDate: "",
                  }));
                }
              }}
              error={errors.startDate}
              editable={!saving}
              keyboardType="number-pad"
              maxLength={10}
            />

            {/* DATA DE TÉRMINO */}

            <Input
              label="Data de término"
              icon="calendar-outline"
              placeholder="DD/MM/AAAA"
              value={endDate}
              onChangeText={(value: string) => {
                setEndDate(maskDateBR(value));

                if (errors.endDate) {
                  setErrors((previous) => ({
                    ...previous,
                    endDate: "",
                  }));
                }
              }}
              error={errors.endDate}
              editable={!saving}
              keyboardType="number-pad"
              maxLength={10}
            />

            {/* SALVAR */}

            {saving ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
                  color={theme.colors.primary}
                />

                <Text style={styles.loadingText}>
                  Criando atividade...
                </Text>
              </View>
            ) : (
              <Button
                title="Criar atividade"
                onPress={handleCreate}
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
// 4. ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 40,
  },

  content: {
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
    lineHeight: 20,
  },

  loadingContainer: {
    alignItems: "center",
    paddingVertical: 16,
    gap: 12,
  },

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
  },
});
