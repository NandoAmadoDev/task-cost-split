/**
 * TASK-COST-SPLIT
 * Utilitários de datas brasileiras.
 *
 * Interface: DD/MM/AAAA
 * API e PostgreSQL: YYYY-MM-DD
 */

// ========================================
// VERIFICAR DATA BRASILEIRA
// ========================================

export function isValidDateBR(value: string): boolean {
  // Exigir exatamente DD/MM/AAAA
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    return false;
  }

  const [day, month, year] = value
    .split("/")
    .map(Number);

  if (year < 1 || year > 9999) {
    return false;
  }

  if (month < 1 || month > 12) {
    return false;
  }

  if (day < 1 || day > 31) {
    return false;
  }

  // Construir a data em UTC para verificar
  // os dias reais de cada mês.
  const date = new Date(0);

  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// ========================================
// CONVERTER DD/MM/AAAA PARA YYYY-MM-DD
// ========================================

export function dateBRToISO(
  value: string
): string | null {
  if (!value.trim()) return null;

  if (!isValidDateBR(value)) {
    throw new Error("Data brasileira inválida.");
  }

  const [day, month, year] = value.split("/");

  return `${year}-${month}-${day}`;
}

// ========================================
// CONVERTER YYYY-MM-DD PARA DD/MM/AAAA
// ========================================

export function dateISOToBR(
  value: string | null | undefined
): string {
  if (!value) return "";

  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!parts) return "";

  const [, year, month, day] = parts;

  return `${day}/${month}/${year}`;
}

// ========================================
// VALIDAR PERÍODO
// ========================================

export function isValidDateRangeBR(
  startDate: string,
  endDate: string
): boolean {
  // Campos vazios continuam permitidos.
  if (!startDate || !endDate) return true;

  if (
    !isValidDateBR(startDate) ||
    !isValidDateBR(endDate)
  ) {
    return false;
  }

  const start = dateBRToISO(startDate);
  const end = dateBRToISO(endDate);

  return start !== null &&
    end !== null &&
    end >= start;
}

// ========================================
// MÁSCARA DD/MM/AAAA
// ========================================

export function maskDateBR(value: string): string {
  // Aceitar somente números e limitar a 8 dígitos
  const digits = value.replace(/\D/g, "").slice(0, 8);

  if (digits.length <= 2) return digits;

  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }

  return (
    `${digits.slice(0, 2)}/` +
    `${digits.slice(2, 4)}/` +
    digits.slice(4)
  );
}
