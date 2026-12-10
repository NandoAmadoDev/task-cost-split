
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

import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { theme } from "../../../styles/theme";

import { participantService } from "../../../services/participant.service";
import { setAuthToken } from "../../../services/api";
import { getToken } from "../../../utils/auth-storage";

import type { PixKeyType } from "../../../types/participant";

import {
  PixFields,
  validatePix,
  buildPixPayload,
} from "../../../components/participants/PixFields";

// ========================================
// 1. VALIDAÇÃO DE E-MAIL
// ========================================

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// ========================================
// 2. TELA DE CADASTRO DE PARTICIPANTES
// ========================================

export default function CreateParticipant() {
  const router = useRouter();

  // ID da atividade recebido pela navegação
  const { activityId } = useLocalSearchParams<{
    activityId: string;
  }>();

  // ========================================
  // CAMPOS DO PARTICIPANTE
  // ========================================

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  // ========================================
  // CAMPOS PIX - ETAPA 12.2.3
  // ========================================

  const [pixType, setPixType] =
    useState<PixKeyType | null>(null);

  const [pixKey, setPixKey] = useState("");
  const [pixHolderName, setPixHolderName] = useState("");
  const [pixCity, setPixCity] = useState("");

  // Controle de gravação
  const [saving, setSaving] = useState(false);

  // Mensagens de validação
  const [errors, setErrors] = useState({
    name: "",
    email: "",
  });

  // ========================================
  // 3. VOLTAR PARA OS DETALHES
  // ========================================

  function handleBack() {
    if (saving) return;

    if (!activityId || typeof activityId !== "string") {
      router.replace("/home");
      return;
    }

    router.replace({
      pathname: "/activity/[id]",
      params: { id: activityId },
    });
  }

  // ========================================
  // 4. VALIDAR E SALVAR PARTICIPANTE
  // POST /api/v1/activities/:id/participants
  // ========================================

  async function handleSave() {
    if (saving) return;

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    const newErrors = {
      name: "",
      email: "",
    };

    // Validar nome
    if (normalizedName.length < 2) {
      newErrors.name =
        "Informe pelo menos 2 caracteres.";
    } else if (normalizedName.length > 150) {
      newErrors.name =
        "O nome deve ter no máximo 150 caracteres.";
    }

    // O e-mail é opcional, mas deve ser válido
    // quando informado.
    if (normalizedEmail) {
      if (
        normalizedEmail.length > 254 ||
        !isValidEmail(normalizedEmail)
      ) {
        newErrors.email = "Informe um e-mail válido.";
      }
    }

    setErrors(newErrors);

    // Interromper caso exista erro no nome ou e-mail
    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    // ========================================
    // VALIDAR DADOS PIX
    // ========================================

    const pixError = validatePix(
      pixType,
      pixKey,
      pixHolderName,
      pixCity
    );

    if (pixError) {
      if (Platform.OS === "web") {
        window.alert(pixError);
      } else {
        Alert.alert("Dados PIX", pixError);
      }

      return;
    }

    // Verificar atividade selecionada
    if (!activityId || typeof activityId !== "string") {
      const message = "Atividade não identificada.";

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro", message);
      }

      return;
    }

    setSaving(true);

    try {
      // Recuperar token JWT
      const token = await getToken();

      if (!token) {
        router.replace("/sign-in");
        return;
      }

      setAuthToken(token);

      // ========================================
      // CADASTRAR PARTICIPANTE COM DADOS PIX
      // ========================================

      await participantService.create(activityId, {
        name: normalizedName,
        email: normalizedEmail || null,

        ...buildPixPayload(
          pixType,
          pixKey,
          pixHolderName,
          pixCity
        ),
      });

      // ========================================
      // CADASTRO CONCLUÍDO
      // Retornar aos detalhes da atividade.
      // A listagem será consultada novamente.
      // ========================================

      router.replace({
        pathname: "/activity/[id]",
        params: { id: activityId },
      });

    } catch (error: unknown) {
      let message =
        "Não foi possível cadastrar o participante.";

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (!error.response) {
          message = "Não foi possível conectar à API.";
        } else if (status === 409) {
          message =
            "Este e-mail já está cadastrado nesta atividade.";
        } else if (status === 401) {
          message =
            "Sua sessão expirou. Entre novamente.";
        } else if (status === 404) {
          message = "Atividade não encontrada.";
        } else if (status === 400) {
          const apiMessage = error.response?.data?.message;

          message =
            typeof apiMessage === "string"
              ? apiMessage
              : "Verifique os dados do participante e do PIX.";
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
  // 5. FORMULÁRIO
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
            Adicionar participante
          </Text>

          <Text style={styles.subtitle}>
            Cadastre uma pessoa para participar
            desta atividade e compartilhar despesas.
          </Text>

          {/* FORMULÁRIO */}

          <View style={styles.form}>

            <Input
              label="Nome do participante"
              icon="person-outline"
              placeholder="Digite o nome"
              value={name}
              onChangeText={setName}
              error={errors.name}
              editable={!saving}
              maxLength={150}
              autoCapitalize="words"
            />

            <Input
              label="E-mail (opcional)"
              icon="mail-outline"
              placeholder="exemplo@email.com"
              value={email}
              onChangeText={setEmail}
              error={errors.email}
              editable={!saving}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={254}
            />

            <Text style={styles.helper}>
              O e-mail é opcional. Você poderá
              cadastrar participantes apenas com
              o nome.
            </Text>

            {/* ========================================
                DADOS PIX DO PARTICIPANTE
                ETAPA 12.2.3
            ======================================== */}

            <PixFields
              type={pixType}
              setType={setPixType}
              pixKey={pixKey}
              setPixKey={setPixKey}
              holderName={pixHolderName}
              setHolderName={setPixHolderName}
              city={pixCity}
              setCity={setPixCity}
              disabled={saving}
            />

            {/* BOTÃO SALVAR */}

            {saving ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
                  color={theme.colors.primary}
                />

                <Text style={styles.loadingText}>
                  Cadastrando participante...
                </Text>
              </View>
            ) : (
              <Button
                title="Salvar participante"
                onPress={handleSave}
              />
            )}

            {/* BOTÃO CANCELAR */}

            <Button
              title="Voltar para detalhes"
              variant="secondary"
              onPress={handleBack}
            />

          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ========================================
// 6. ESTILOS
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
