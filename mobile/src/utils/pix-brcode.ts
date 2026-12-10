/** Gera um BR Code PIX estático (EMV), sem qualquer chamada à rede. */
export type StaticPixInput = {
  key: string;
  holderName: string;
  city: string;
  amount: number;
};

function tlv(id: string, value: string): string {
  if (value.length > 99) throw new Error("Campo PIX excedeu o limite permitido.");
  return id + String(value.length).padStart(2, "0") + value;
}

function plainText(value: string, length: number): string {
  return value.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 .\-]/g, "")
    .trim().replace(/\s+/g, " ").toUpperCase().slice(0, length);
}

function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function createStaticPixCode(input: StaticPixInput): string {
  const key = input.key.trim();
  const name = plainText(input.holderName, 25);
  const city = plainText(input.city, 15);
  const cents = Math.round(input.amount * 100);
  if (!key || key.length > 77 || !/^[\x20-\x7e]+$/.test(key)) {
    throw new Error("Chave PIX inválida para gerar o QR Code.");
  }
  if (!name || !city) throw new Error("Cadastre o titular e a cidade do recebedor.");
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 9999999999999) {
    throw new Error("Informe um valor PIX válido.");
  }

  const merchant = tlv("00", "br.gov.bcb.pix") + tlv("01", key);
  const payload =
    tlv("00", "01") +
    tlv("26", merchant) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", (cents / 100).toFixed(2)) +
    tlv("58", "BR") +
    tlv("59", name) +
    tlv("60", city) +
    tlv("62", tlv("05", "***")) +
    "6304";
  return payload + crc16(payload);
}
