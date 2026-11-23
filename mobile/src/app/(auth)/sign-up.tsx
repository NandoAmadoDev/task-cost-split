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

import { authService } from "../../services/auth.service";
import { setAuthToken } from "../../services/api";
import { saveToken } from "../../utils/auth-storage";

export default function SignUp() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [errors, setErrors] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  async function handleSignUp() {
    if (loading) return;

    const newErrors = {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    };

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // Validação do nome
    if (!name.trim()) {
      newErrors.name = "Informe seu nome.";
    } else if (name.trim().length < 2) {
      newErrors.name = "Informe pelo menos 2 caracteres.";
    } else if (name.trim().length > 120) {
      newErrors.name = "Nome muito longo.";
    }

    // Validação do e-mail
    if (!email.trim()) {
      newErrors.email = "Informe seu e-mail.";
    } else if (!emailRegex.test(email.trim())) {
      newErrors.email = "Informe um e-mail válido.";
    }

    // Validação da senha
    if (!password) {
      newErrors.password = "Informe uma senha.";
    } else if (password.length < 8) {
      newErrors.password = "Utilize pelo menos 8 caracteres.";
    } else if (password.length > 128) {
      newErrors.password = "Senha muito longa.";
    }

    // Confirmação da senha
    if (!confirmPassword) {
      newErrors.confirmPassword = "Confirme sua senha.";
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = "As senhas não coincidem.";
    }

    setErrors(newErrors);

    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    setLoading(true);

    try {
      // Cadastrar usuário na API
      const result = await authService.signUp({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      });

      if (!result.token) {
        throw new Error(
          "A API não retornou o token de autenticação."
        );
      }

      // Armazenar autenticação
      await saveToken(result.token);
      setAuthToken(result.token);

      // Limpar senhas
      setPassword("");
      setConfirmPassword("");

      // Ir para Home automaticamente
      router.replace("/home");

    } catch (error: unknown) {
      let message = "Não foi possível criar sua conta.";

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;

        if (!error.response) {
          message =
            "Não foi possível conectar à API. " +
            "Verifique se o backend está funcionando.";
        } else if (status === 409) {
          message = "Este e-mail já está cadastrado.";

          setErrors((previous) => ({
            ...previous,
            email: message,
          }));
        } else if (status === 400) {
          message =
            error.response.data?.message ||
            "Verifique os dados informados.";
        } else if (status && status >= 500) {
          message = "Erro no servidor. Tente novamente.";
        } else {
          message =
            error.response.data?.message ||
            "Erro ao criar conta.";
        }
      } else if (error instanceof Error) {
        message = error.message;
      }

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro no cadastro", message);
      }

    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoContainer}>
          <Text style={styles.logoIcon}>◆</Text>
          <Text style={styles.logoText}>TASK COST SPLIT</Text>
        </View>

        <Text style={styles.title}>Crie sua conta</Text>

        <Text style={styles.subtitle}>
          Cadastre-se para organizar e dividir
          suas despesas com outras pessoas.
        </Text>

        <View style={styles.form}>
          <Input
            label="Nome"
            icon="person-outline"
            placeholder="Seu nome completo"
            autoCapitalize="words"
            value={name}
            onChangeText={setName}
            error={errors.name}
          />

          <Input
            label="E-mail"
            icon="mail-outline"
            placeholder="Seu e-mail"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
            error={errors.email}
          />

          <Input
            label="Senha"
            icon="lock-closed-outline"
            placeholder="Crie uma senha"
            isPassword
            value={password}
            onChangeText={setPassword}
            error={errors.password}
          />

          <Input
            label="Confirmar senha"
            icon="lock-closed-outline"
            placeholder="Repita sua senha"
            isPassword
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            error={errors.confirmPassword}
          />

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator
                size="large"
                color={theme.colors.primary}
              />

              <Text style={styles.loadingText}>
                Criando sua conta...
              </Text>
            </View>
          ) : (
            <Button
              title="Criar conta"
              onPress={handleSignUp}
            />
          )}

          <Button
            title="Voltar para o login"
            variant="secondary"
            onPress={() => router.replace("/sign-in")}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.xxxl,
  },

  logoContainer: {
    alignItems: "center",
    marginBottom: theme.spacing.xxl,
    gap: theme.spacing.sm,
  },

  logoIcon: {
    fontSize: 36,
    color: theme.colors.primary,
  },

  logoText: {
    color: theme.colors.primary,
    fontSize: theme.fontSizes.lg,
    fontWeight: "bold",
    letterSpacing: 2,
  },

  title: {
    color: theme.colors.text,
    fontSize: theme.fontSizes.xxl,
    fontWeight: "bold",
    textAlign: "center",
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.md,
    textAlign: "center",
    lineHeight: 22,
    marginTop: theme.spacing.md,
  },

  form: {
    marginTop: theme.spacing.xxl,
    gap: theme.spacing.base,
  },

  loadingContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing.md,
    gap: theme.spacing.md,
  },

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.md,
  },
});
