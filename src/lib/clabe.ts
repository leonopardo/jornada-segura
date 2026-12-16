// Validación de CLABE interbancaria (18 dígitos) con dígito verificador
// y catálogo de bancos por los primeros 3 dígitos. Sin dependencias de servidor.

const WEIGHTS = [3, 7, 1];

export function clabeCheckDigit(first17: string): number {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += (Number(first17[i]) * WEIGHTS[i % 3]!) % 10;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidClabe(clabe: string): boolean {
  if (!/^[0-9]{18}$/.test(clabe)) return false;
  return clabeCheckDigit(clabe.slice(0, 17)) === Number(clabe[17]);
}

/** Construye una CLABE válida a partir de 17 dígitos (útil para datos demo). */
export function buildClabe(first17: string): string {
  if (!/^[0-9]{17}$/.test(first17)) throw new Error("Se requieren 17 dígitos");
  return first17 + clabeCheckDigit(first17);
}

const BANKS: Record<string, string> = {
  "002": "Banamex",
  "012": "BBVA México",
  "014": "Santander",
  "019": "Banjército",
  "021": "HSBC",
  "030": "BanBajío",
  "036": "Inbursa",
  "042": "Mifel",
  "044": "Scotiabank",
  "058": "Banregio",
  "059": "Invex",
  "062": "Afirme",
  "072": "Banorte",
  "106": "Bank of America",
  "113": "Ve por Más",
  "127": "Banco Azteca",
  "128": "Autofin",
  "130": "Compartamos",
  "132": "Multiva",
  "133": "Actinver",
  "136": "Intercam",
  "137": "BanCoppel",
  "140": "Consubanco",
  "143": "CIBanco",
  "145": "Bbase",
  "147": "Bankaool",
  "152": "Bancrea",
  "156": "Sabadell",
  "166": "Banco del Bienestar",
  "638": "Nu México",
  "646": "STP",
  "699": "Fondeadora",
  "722": "Mercado Pago",
  "728": "Spin by OXXO",
};

export function bankFromClabe(clabe: string): { code: string; name: string } {
  const code = clabe.slice(0, 3);
  return { code, name: BANKS[code] ?? `Banco ${code}` };
}

export function maskClabe(last4: string): string {
  return `•••• •••• •••• ••${last4}`;
}

export function maskPhone(last4: string): string {
  return `•• •••• ${last4}`;
}
