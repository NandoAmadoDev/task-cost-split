import { useState } from "react";

import {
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

export default function SignUp() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [errors, setErrors] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  function handleSignUp() {
    const newErrors = {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    };

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!name.trim()) {
      newErrors.name = "Informe seu nome.";
    }

    if (!email.trim()) {
      newErrors.email = "Informe seu e-mail.";
    } else if (!emailRegex.test(email.trim())) {
      newErrors.email = "Informe um e-mail válido.";
    }

    if (!password) {
      newErrors.password = "Informe uma senha.";
    } else if (password.length < 6) {
      newErrors.password = "Utilize pelo menos 6 caracteres.";
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = "Confirme sua senha.";
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = "As senhas não coincidem.";
    }

    setErrors(newErrors);

    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    Alert.alert(
      "Validação concluída",
      "O formulário está pronto para a integração com a API."
    );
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

          <Button
            title="Criar conta"
            onPress={handleSignUp}
          />

          <Button
            title="Voltar para o login"
            variant="secondary"
            onPress={() => router.back()}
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
});