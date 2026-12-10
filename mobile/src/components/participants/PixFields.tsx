
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Input } from "../ui/Input";
import { theme } from "../../styles/theme";

import type {
  PixKeyType,
  ParticipantPixFields,
} from "../../types/participant";

type Props = {
  type: PixKeyType | null;
  setType: (value: PixKeyType | null) => void;
  pixKey: string;
  setPixKey: (value: string) => void;
  holderName: string;
  setHolderName: (value: string) => void;
  city: string;
  setCity: (value: string) => void;
  disabled?: boolean;
};

const types: { value: PixKeyType; label: string }[] = [
  { value: "cpf", label: "CPF" },
  { value: "cnpj", label: "CNPJ" },
  { value: "email", label: "E-mail" },
  { value: "phone", label: "Celular" },
  { value: "random", label: "Aleatória" },
];

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

// ========================================
// MÁSCARA CPF
// ========================================

function maskCPF(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);

  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

// ========================================
// MÁSCARA CNPJ
// ========================================

function maskCNPJ(value: string): string {
  const digits = onlyDigits(value).slice(0, 14);

  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

// ========================================
// MÁSCARA CELULAR
// ========================================

function localPhoneDigits(value: string): string {
  let digits = onlyDigits(value);

  // Aceita tanto +55 (11) 99999-9999
  // quanto 11999999999.
  if (value.trim().startsWith("+55")) {
    digits = digits.slice(2);
  } else if (digits.length > 11 && digits.startsWith("55")) {
    digits = digits.slice(2);
  }

  return digits.slice(0, 11);
}

function maskPhone(value: string): string {
  const digits = localPhoneDigits(value);

  if (!digits) return "";

  const ddd = digits.slice(0, 2);
  const number = digits.slice(2);

  if (digits.length <= 2) {
    return `+55 (${ddd}`;
  }

  if (number.length <= 4) {
    return `+55 (${ddd}) ${number}`;
  }

  if (number.length <= 8 && digits.length <= 10) {
    return `+55 (${ddd}) ${number.slice(0, 4)}-${number.slice(4)}`;
  }

  if (number.length <= 5) {
    return `+55 (${ddd}) ${number}`;
  }

  return `+55 (${ddd}) ${number.slice(0, 5)}-${number.slice(5)}`;
}

// ========================================
// FORMATAR CHAVE POR TIPO
// ========================================

function maskPixKey(
  type: PixKeyType | null,
  value: string
): string {
  switch (type) {
    case "cpf":
      return maskCPF(value);

    case "cnpj":
      return maskCNPJ(value);

    case "phone":
      return maskPhone(value);

    case "email":
      return value.trimStart().slice(0, 254);

    case "random":
      return value.slice(0, 36);

    default:
      return value;
  }
}

// ========================================
// NORMALIZAR CHAVE PARA A API
// ========================================

function normalizePixKey(
  type: PixKeyType | null,
  value: string
): string {
  const key = value.trim();

  switch (type) {
    case "cpf":
    case "cnpj":
      return onlyDigits(key);

    case "phone":
      return `+55${localPhoneDigits(key)}`;

    case "email":
      return key.toLowerCase();

    case "random":
      return key.toLowerCase();

    default:
      return "";
  }
}

// ========================================
// VALIDAR CPF
// ========================================

function isValidCPF(value: string): boolean {
  const cpf = onlyDigits(value);

  if (!/^\d{11}$/.test(cpf)) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  for (let digit = 9; digit <= 10; digit++) {
    let sum = 0;

    for (let i = 0; i < digit; i++) {
      sum += Number(cpf[i]) * (digit + 1 - i);
    }

    const remainder = (sum * 10) % 11;
    const expected = remainder === 10 ? 0 : remainder;

    if (expected !== Number(cpf[digit])) {
      return false;
    }
  }

  return true;
}

// ========================================
// VALIDAR CNPJ
// ========================================

function isValidCNPJ(value: string): boolean {
  const cnpj = onlyDigits(value);

  if (!/^\d{14}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const calculateDigit = (
    base: string,
    weights: number[]
  ): number => {
    const sum = weights.reduce(
      (total, weight, index) =>
        total + Number(base[index]) * weight,
      0
    );

    const remainder = sum % 11;

    return remainder < 2 ? 0 : 11 - remainder;
  };

  const firstWeights = [
    5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2,
  ];

  const secondWeights = [
    6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2,
  ];

  const first = calculateDigit(
    cnpj.slice(0, 12),
    firstWeights
  );

  const second = calculateDigit(
    cnpj.slice(0, 12) + first,
    secondWeights
  );

  return (
    first === Number(cnpj[12]) &&
    second === Number(cnpj[13])
  );
}

// ========================================
// VALIDAR E-MAIL
// ========================================

function isValidEmail(value: string): boolean {
  const email = value.trim();

  return (
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

// ========================================
// VALIDAR CELULAR BRASILEIRO
// ========================================

function isValidPhone(value: string): boolean {
  const normalized = normalizePixKey("phone", value);

  // DDD válido e celular com 9 dígitos,
  // começando pelo número 9.
  return /^\+55[1-9][0-9]9\d{8}$/.test(normalized);
}

// ========================================
// VALIDAR TODOS OS DADOS PIX
// ========================================

export function validatePix(
  type: PixKeyType | null,
  pixKey: string,
  holderName: string,
  city: string
): string | null {
  const key = pixKey.trim();

  if (!type) {
    if (key || holderName.trim() || city.trim()) {
      return "Selecione o tipo de chave PIX.";
    }

    return null;
  }

  if (!key) {
    return "Informe a chave PIX.";
  }

  switch (type) {
    case "cpf":
      if (!isValidCPF(key)) {
        return "Informe um CPF válido.";
      }
      break;

    case "cnpj":
      if (!isValidCNPJ(key)) {
        return "Informe um CNPJ válido.";
      }
      break;

    case "email":
      if (!isValidEmail(key)) {
        return "Informe um e-mail válido.";
      }
      break;

    case "phone":
      if (!isValidPhone(key)) {
        return "Informe um celular válido com DDD.";
      }
      break;

    case "random":
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          key
        )
      ) {
        return "Informe uma chave aleatória UUID válida.";
      }
      break;
  }

  if (!holderName.trim()) {
    return "Informe o nome do titular do PIX.";
  }

  if (!city.trim()) {
    return "Informe a cidade do titular.";
  }

  return null;
}

// ========================================
// MONTAR DADOS PARA ENVIO À API
// ========================================

export function buildPixPayload(
  type: PixKeyType | null,
  pixKey: string,
  holderName: string,
  city: string
): ParticipantPixFields {
  return {
    pix_key_type: type,
    pix_key: type
      ? normalizePixKey(type, pixKey)
      : null,
    pix_holder_name: type
      ? holderName.trim()
      : null,
    pix_city: type
      ? city.trim()
      : null,
  };
}

// ========================================
// COMPONENTE PIX
// ========================================

export function PixFields({
  type,
  setType,
  pixKey,
  setPixKey,
  holderName,
  setHolderName,
  city,
  setCity,
  disabled = false,
}: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        Dados PIX
      </Text>

      <Text style={styles.helper}>
        Opcional. Informe uma chave PIX para receber
        pagamentos e gerar o QR Code automaticamente.
      </Text>

      <Text style={styles.label}>
        Tipo de chave PIX
      </Text>

      <View style={styles.options}>
        {types.map((option) => (
          <Pressable
            key={option.value}
            disabled={disabled}
            accessibilityRole="button"
            onPress={() => {
              if (type !== option.value) {
                setType(option.value);
                setPixKey("");
              }
            }}
            style={[
              styles.option,
              type === option.value &&
                styles.optionActive,
            ]}
          >
            <Text
              style={[
                styles.optionText,
                type === option.value &&
                  styles.optionTextActive,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {type !== null && (
        <>
          <Input
            label="Chave PIX"
            icon="key-outline"
            placeholder={
              type === "cpf"
                ? "000.000.000-00"
                : type === "cnpj"
                  ? "00.000.000/0000-00"
                  : type === "phone"
                    ? "+55 (11) 99999-9999"
                    : type === "email"
                      ? "exemplo@email.com"
                      : "UUID da chave aleatória"
            }
            value={maskPixKey(type, pixKey)}
            onChangeText={(value) =>
              setPixKey(maskPixKey(type, value))
            }
            editable={!disabled}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={
              type === "cpf"
                ? 14
                : type === "cnpj"
                  ? 18
                  : type === "phone"
                    ? 19
                    : type === "email"
                      ? 254
                      : 36
            }
            keyboardType={
              type === "cpf" || type === "cnpj"
                ? "number-pad"
                : type === "phone"
                  ? "phone-pad"
                  : type === "email"
                    ? "email-address"
                    : "default"
            }
          />

          <Input
            label="Nome do titular"
            icon="person-outline"
            placeholder="Nome do titular da conta"
            value={holderName}
            onChangeText={setHolderName}
            editable={!disabled}
            maxLength={150}
            autoCapitalize="words"
          />

          <Input
            label="Cidade do titular"
            icon="location-outline"
            placeholder="Ex.: SAO PAULO"
            value={city}
            onChangeText={setCity}
            editable={!disabled}
            maxLength={100}
            autoCapitalize="words"
          />

          <Pressable
            disabled={disabled}
            onPress={() => {
              setType(null);
              setPixKey("");
              setHolderName("");
              setCity("");
            }}
          >
            <Text style={styles.remove}>
              Remover dados PIX
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

// ========================================
// ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    gap: 16,
    borderTopWidth: 1,
    borderTopColor: "#34343E",
    paddingTop: 24,
  },

  title: {
    color: theme.colors.text,
    fontSize: 19,
    fontWeight: "bold",
  },

  helper: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 20,
  },

  label: {
    color: theme.colors.textSecondary,
    fontSize: 13,
  },

  options: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  option: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#34343E",
    backgroundColor: "#18181F",
  },

  optionActive: {
    borderColor: theme.colors.primary,
    backgroundColor: "#123B2C",
  },

  optionText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
  },

  optionTextActive: {
    color: theme.colors.primary,
    fontWeight: "bold",
  },

  remove: {
    color: "#FCA5A5",
    fontSize: 13,
    fontWeight: "bold",
  },
});
