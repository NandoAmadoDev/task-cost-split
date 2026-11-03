import { useState } from "react";

import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";

import { theme } from "../../styles/theme";

type IconName = React.ComponentProps<
  typeof Ionicons
>["name"];

type InputProps = TextInputProps & {
  label?: string;
  error?: string;
  icon?: IconName;
  isPassword?: boolean;
};

export function Input({
  label,
  error,
  icon,
  isPassword = false,
  secureTextEntry,
  style,
  ...rest
}: InputProps) {
  const [passwordVisible, setPasswordVisible] =
    useState(false);

  const hideText = isPassword
    ? !passwordVisible
    : secureTextEntry;

  return (
    <View style={styles.container}>
      {label && (
        <Text style={styles.label}>{label}</Text>
      )}

      <View
        style={[
          styles.inputContainer,
          !!error && styles.inputError,
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={20}
            color={theme.colors.textMuted}
          />
        )}

        <TextInput
          {...rest}
          style={[styles.input, style]}
          placeholderTextColor={
            theme.colors.placeholder
          }
          secureTextEntry={hideText}
          autoCapitalize={
            isPassword ? "none" : rest.autoCapitalize
          }
        />

        {isPassword && (
          <Pressable
            onPress={() =>
              setPasswordVisible((previous) => !previous)
            }
            accessibilityRole="button"
            accessibilityLabel={
              passwordVisible
                ? "Ocultar senha"
                : "Mostrar senha"
            }
          >
            <Ionicons
              name={
                passwordVisible
                  ? "eye-off-outline"
                  : "eye-outline"
              }
              size={20}
              color={theme.colors.textMuted}
            />
          </Pressable>
        )}
      </View>

      {!!error && (
        <Text style={styles.error}>{error}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    gap: theme.spacing.sm,
  },

  label: {
    color: theme.colors.text,
    fontSize: theme.fontSizes.md,
    fontWeight: "500",
  },

  inputContainer: {
    height: 52,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.input,
    paddingHorizontal: theme.spacing.base,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
  },

  input: {
    flex: 1,
    color: theme.colors.text,
    fontSize: theme.fontSizes.base,
    paddingVertical: 0,
  },

  inputError: {
    borderColor: theme.colors.danger,
  },

  error: {
    color: theme.colors.danger,
    fontSize: theme.fontSizes.sm,
  },
});