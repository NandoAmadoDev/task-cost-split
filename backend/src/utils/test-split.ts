import {
  calculateSplit,
  type SplitParticipant,
} from "./split-calculator";

const participants: SplitParticipant[] = [
  { id: "1", name: "Fernando" },
  { id: "2", name: "Marcelo" },
  { id: "3", name: "Romeu" },
];

// ========================================
// TESTE 1: DIVISÃO IGUALITÁRIA
// ========================================

const equalResult = calculateSplit(
  participants,
  [
    {
      id: "despesa-1",
      paid_by_participant_id: "2",
      amount: "150.00",
    },
  ]
);

console.log("\n=== TESTE 1: IGUALITÁRIA ===");
console.log("Total:", equalResult.total);
console.table(equalResult.balances);
console.table(equalResult.transfers);

// ========================================
// TESTE 2: DIVISÃO PERSONALIZADA
//
// Marcelo pagou R$ 150,00.
// Apenas Fernando e Marcelo participaram.
// Romeu não deve pagar nada.
// ========================================

const customResult = calculateSplit(
  participants,
  [
    {
      id: "despesa-2",
      paid_by_participant_id: "2",
      amount: "150.00",
      participant_ids: ["1", "2"],
    },
  ]
);

console.log("\n=== TESTE 2: PERSONALIZADA ===");
console.log("Total:", customResult.total);
console.table(customResult.balances);
console.table(customResult.transfers);

// ========================================
// TESTE 3: DESPESA COM CENTAVOS
// ========================================

const centsResult = calculateSplit(
  participants,
  [
    {
      id: "despesa-3",
      paid_by_participant_id: "2",
      amount: "100.00",
      participant_ids: ["1", "2", "3"],
    },
  ]
);

console.log("\n=== TESTE 3: CENTAVOS ===");
console.table(centsResult.balances);
console.table(centsResult.transfers);
