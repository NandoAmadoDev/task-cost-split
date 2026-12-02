/**
 * Máscara monetária pt-BR para cadastro/edição de despesas.
 * O usuário digita apenas dígitos, da direita para a esquerda,
 * e os dois últimos são os centavos.
 * Exemplos: 1 -> 0,01; 123456 -> 1.234,56.
 * Envia à API o valor como number: 1234.56.
 */

const formatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Máscara durante a digitação, limitada a R$ 9.999.999.999,99. */
export function maskCurrencyBR(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 12);
  if (!digits) return "";
  return formatter.format(Number(digits) / 100);
}

/** Lê texto formatado e devolve um número válido para a API. */
export function parseCurrencyBR(value: string): number | null {
  const normalized = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(normalized)) {
    return null;
  }
  const amount = Number(normalized.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999.99) {
    return null;
  }
  return amount;
}

/** Formata valor existente da API para aparecer na edição. */
export function formatCurrencyInputBR(value: number | string): string {
  if (value === "" || value === null || value === undefined) return "";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  return formatter.format(amount);
}
