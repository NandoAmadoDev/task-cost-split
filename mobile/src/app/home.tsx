import { useEffect, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useRouter } from "expo-router";

import { Button } from "../components/ui/Button";
import { theme } from "../styles/theme";

import { authService } from "../services/auth.service";
import { setAuthToken } from "../services/api";

import {
  getToken,
  removeToken,
} from "../utils/auth-storage";

import type { User } from "../types/auth";

export default function Home() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const token = await getToken();

        if (!token) {
          router.replace("/sign-in");
          return;
        }

        setAuthToken(token);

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

    loadProfile();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    try {
      await removeToken();
      setAuthToken(null);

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

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.logo}>
          ◆ TASK COST SPLIT
        </Text>

        <Text style={styles.title}>
          Bem-vindo, {user.name}!
        </Text>

        <Text style={styles.subtitle}>
          Seu login foi realizado com sucesso.
        </Text>

        <View style={styles.card}>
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

        <Button
          title="Sair da conta"
          variant="secondary"
          onPress={handleLogout}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: "center",
    padding: 24,
  },

  content: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    gap: 24,
  },

  logo: {
    color: theme.colors.primary,
    fontWeight: "bold",
    letterSpacing: 2,
    fontSize: 18,
    textAlign: "center",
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
  },

  card: {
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
});
