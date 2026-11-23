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

export default function SignIn() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [errors, setErrors] = useState({
    email: "",
    password: "",
  });

  async function handleLogin() {
    if (loading) return;

    const newErrors = {
      email: "",
      password: "",
    };

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email.trim()) {
      newErrors.email = "Informe seu e-mail.";
    } else if (!emailRegex.test(email.trim())) {
      newErrors.email = "Informe um e-mail válido.";
    }

    if (!password.trim()) {
      newErrors.password = "Informe sua senha.";
    }

    setErrors(newErrors);

    if (newErrors.email || newErrors.password) {
      return;
    }

    setLoading(true);

    try {
      const result = await authService.signIn({
        email: email.trim().toLowerCase(),
        password,
      });

      if (!result.token) {
        throw new Error("A API não retornou um token.");
      }

      await saveToken(result.token);
      setAuthToken(result.token);

      setPassword("");

      router.replace("/home");

    } catch (error: unknown) {
      let message = "Não foi possível realizar o login.";

      if (axios.isAxiosError(error)) {
        if (!error.response) {
          message =
            "Não foi possível conectar à API. " +
            "Verifique se o backend está funcionando.";
        } else if (error.response.status === 401) {
          message = "E-mail ou senha incorretos.";
        } else if (error.response.status === 400) {
          message = "Verifique os dados informados.";
        } else if (error.response.status >= 500) {
          message = "Erro no servidor. Tente novamente.";
        } else {
          message =
            error.response.data?.message ||
            "Erro ao autenticar.";
        }
      } else if (error instanceof Error) {
        message = error.message;
      }

      if (Platform.OS === "web") {
        window.alert(message);
      } else {
        Alert.alert("Erro no login", message);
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

        <View style={styles.formContainer}>
          <Text style={styles.title}>Entre na sua conta</Text>

          <Text style={styles.subtitle}>
            Acesse suas atividades e acompanhe
            suas despesas compartilhadas.
          </Text>

          <View style={styles.form}>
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
              placeholder="Sua senha"
              isPassword
              value={password}
              onChangeText={setPassword}
              error={errors.password}
              onSubmitEditing={handleLogin}
              returnKeyType="done"
            />

            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
                  color={theme.colors.primary}
                />
                <Text style={styles.loadingText}>
                  Entrando...
                </Text>
              </View>
            ) : (
              <Button
                title="Entrar"
                onPress={handleLogin}
              />
            )}
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Ainda não tem uma conta?
            </Text>

            <Button
              title="Criar uma conta"
              variant="secondary"
              onPress={() => router.push("/sign-up")}
            />
          </View>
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
    marginBottom: 48,
    gap: theme.spacing.sm,
  },

  logoIcon: {
    fontSize: 40,
    color: theme.colors.primary,
  },

  logoText: {
    color: theme.colors.primary,
    fontSize: theme.fontSizes.lg,
    fontWeight: "bold",
    letterSpacing: 2,
  },

  formContainer: {
    width: "100%",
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
    marginTop: theme.spacing.xxxl,
    gap: theme.spacing.base,
  },

  footer: {
    marginTop: theme.spacing.xxxl,
    gap: theme.spacing.base,
  },

  footerText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.md,
    textAlign: "center",
  },

  loadingContainer: {
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSizes.md,
  },
});
