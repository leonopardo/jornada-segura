import { describe, expect, it } from "vitest";
import { bankFromClabe, buildClabe, clabeCheckDigit, isValidClabe } from "@/lib/clabe";
import { clabeSchema, phoneSchema } from "@/lib/validation/schemas";

describe("CLABE", () => {
  it("acepta la CLABE pública de pruebas de la documentación de Pey", () => {
    expect(isValidClabe("012180015826225713")).toBe(true);
    expect(bankFromClabe("012180015826225713").name).toBe("BBVA México");
  });

  it("rechaza dígito verificador incorrecto, longitud o caracteres", () => {
    expect(isValidClabe("012180015826225714")).toBe(false);
    expect(isValidClabe("01218001582622571")).toBe(false);
    expect(isValidClabe("01218001582622571a")).toBe(false);
  });

  it("construye CLABEs válidas para datos demo", () => {
    const c = buildClabe("07299912345678901");
    expect(c).toHaveLength(18);
    expect(isValidClabe(c)).toBe(true);
    expect(Number(c[17])).toBe(clabeCheckDigit(c.slice(0, 17)));
  });

  it("normaliza espacios en el esquema y valida", () => {
    expect(clabeSchema.parse("0121 8001 5826 2257 13")).toBe("012180015826225713");
    expect(() => clabeSchema.parse("012180015826225714")).toThrow(/dígito verificador/);
  });

  it("valida teléfono de 10 dígitos", () => {
    expect(phoneSchema.parse("55-1234-5678")).toBe("5512345678");
    expect(() => phoneSchema.parse("551234567")).toThrow();
  });

  it("banco desconocido usa el código", () => {
    expect(bankFromClabe("999000000000000000").name).toBe("Banco 999");
  });
});
