import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
} from "react-native";

import { theme } from "../../styles/theme";

type ButtonProps = PressableProps & {
  title: string;
  variant?: "primary" | "secondary";
  isLoading?: boolean;
};

export function Button({
  title,
  variant = "primary",
  isLoading = false,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <Pressable
      {...rest}
      disabled={isDisabled}
      style={(state) => [
        styles.container,
        variant === "primary"
          ? styles.primary
          : styles.secondary,
        state.pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        typeof style === "function"
          ? style(state)
          : style,
      ]}
    >
      {isLoading ? (
        <ActivityIndicator
          color={
            variant === "primary"
              ? theme.colors.black
              : theme.colors.white
          }
        />
      ) : (
        <Text
          style={[
            styles.title,
            variant === "primary"
              ? styles.primaryText
              : styles.secondaryText,
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 52,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing.base,
  },

  primary: {
    backgroundColor: theme.colors.primary,
  },

  secondary: {
    backgroundColor: theme.colors.surfaceSecondary,
  },

  title: {
    fontSize: theme.fontSizes.base,
    fontWeight: "600",
  },

  primaryText: {
    color: theme.colors.black,
  },

  secondaryText: {
    color: theme.colors.text,
  },

  pressed: {
    opacity: 0.8,
  },

  disabled: {
    opacity: 0.5,
  },
});