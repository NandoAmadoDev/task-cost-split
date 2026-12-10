import { useCallback, useState } from "react";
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
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Button } from "../../../../components/ui/Button";
import { Input } from "../../../../components/ui/Input";
import { theme } from "../../../../styles/theme";

import { participantService } from "../../../../services/participant.service";
import { setAuthToken } from "../../../../services/api";
import { getToken } from "../../../../utils/auth-storage";
import type { PixKeyType } from "../../../../types/participant";
import {
  PixFields,
  validatePix,
  buildPixPayload,
} from "../../../../components/participants/PixFields";

// ========================================
// 1. VALIDAR E-MAIL
// ========================================

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// ========================================
// 2. TELA DE EDIÇÃO DE PARTICIPANTES
// ========================================

export default function EditParticipant() {
  const router = useRouter();

  // ID do participante e da atividade
  const { id, activityId } = useLocalSearchParams<{
    id: string;
    activityId: string;
  }>();

  // Dados do formulário
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  // Dados PIX opcionais
  const [pixType, setPixType] = useState<PixKeyType | null>(null);
  const [pixKey, setPixKey] = useState("");
  const [pixHolderName, setPixHolderName] = useState("");
  const [pixCity, setPixCity] = useState("");

  // Carregamento e gravação
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Mensagens de erro
  const [loadError, setLoadError] = useState("");

  const [errors, setErrors] = useState({
    name: "",
    email: "",
  });

  // ========================================
  // 3. VOLTAR PARA A ATIVIDADE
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
  // 4. CONSULTAR PARTICIPANTE
  //
  // GET /api/v1/activities/:activityId/
  //     participants/:id
  // ========================================

  useFocusEffect(
    useCallback(() => {
      let active = true;

      async function loadParticipant() {
        setLoading(true);
        setLoadError("");

        try {
          // Recuperar sessão autenticada
          const token = await getToken();

          if (!active) return;

          if (!token) {
            router.replace("/sign-in");
            return;
          }

          setAuthToken(token);

          if (!activityId || !id) {
            throw new Error("Identificação inválida.");
          }

          // Consultar participante na API
          const participant =
            await participantService.getById(
              activityId,
              id
            );

          if (!active) return;

          // Preencher o formulário
          setName(participant.name);
          setEmail(participant.email || "");
          setPixType(participant.pix_key_type ?? null);
          setPixKey(participant.pix_key ?? "");
          setPixHolderName(participant.pix_holder_name ?? "");
          setPixCity(participant.pix_city ?? "");

        } catch {
          if (active) {
            setLoadError(
              "Não foi possível carregar o participante."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }

      loadParticipant();

      return () => {
        active = false;
      };
    }, [activityId, id, router])
  );

  // ========================================
  // 5. SALVAR ALTERAÇÕES
  //
  // PUT /api/v1/activities/:activityId/
  //     participants/:id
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
        "Máximo de 150 caracteres.";
    }

    // E-mail é opcional
    if (
      normalizedEmail &&
      (
        normalizedEmail.length > 254 ||
        !isValidEmail(normalizedEmail)
      )
    ) {
      newErrors.email = "Informe um e-mail válido.";
    }

    setErrors(newErrors);

    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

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

    if (!activityId || !id) {
      return;
    }

    setSaving(true);

    try {
      const token = await getToken();

      if (!token) {
        router.replace("/sign-in");
        return;
      }

      setAuthToken(token);

      // Atualizar participante na API
      await participantService.update(
        activityId,
        id,
        {
          name: normalizedName,
          email: normalizedEmail || null,
          ...buildPixPayload(
            pixType,
            pixKey,
            pixHolderName,
            pixCity
          ),
        }
      );

      // Voltar para os detalhes da atividade
      // A listagem será atualizada ao receber foco
      router.replace({
        pathname: "/activity/[id]",
        params: { id: activityId },
      });

    } catch (error: unknown) {
      let message =
        "Não foi possível atualizar o participante.";

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (!error.response) {
          message = "Não foi possível conectar à API.";
        } else if (status === 409) {
          message =
            "Este e-mail já está cadastrado nesta atividade.";
        } else if (status === 404) {
          message = "Participante não encontrado.";
        } else if (status === 401) {
          message = "Sua sessão expirou.";
        } else if (status === 400) {
          const apiMessage = error.response?.data?.message;
          message = typeof apiMessage === "string"
            ? apiMessage
            : "Verifique os dados informados, incluindo os dados PIX.";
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
  // 6. CARREGAMENTO
  // ========================================

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator
          size="large"
          color={theme.colors.primary}
        />

        <Text style={styles.helper}>
          Carregando participante...
        </Text>
      </View>
    );
  }

  // ========================================
  // 7. ERRO AO CARREGAR
  // ========================================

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
  // 8. FORMULÁRIO DE EDIÇÃO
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
            Editar participante
          </Text>

          <Text style={styles.subtitle}>
            Atualize os dados do participante.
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
              O e-mail pode ficar vazio.
            </Text>

            {/* DADOS PIX */}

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

            {/* SALVAR */}

            {saving ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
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
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ========================================
// 9. ESTILOS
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
    gap: 20,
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
    marginTop: 12,
    lineHeight: 22,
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

  errorText: {
    color: "#EF4444",
    fontSize: 14,
    textAlign: "center",
  },
});
