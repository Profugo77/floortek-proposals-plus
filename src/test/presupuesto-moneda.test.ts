import { describe, expect, it } from "vitest";
import { formatMonto, totalesPorMoneda } from "@/types/presupuesto";

const alt = (moneda: "ARS" | "USD" | undefined, total: number) => ({
  moneda, subtotal_materiales: 0, subtotal_mano_obra: total, iva: 0, total,
});

describe("Presupuestos en pesos y dólares", () => {
  it("da dos totales generales, uno en pesos y otro en dólares, sin mezclarlos", () => {
    const grupos = totalesPorMoneda([alt("ARS", 100000), alt("USD", 500), alt("ARS", 50000), alt("USD", 250)]);
    expect(grupos.map((g) => [g.moneda, g.total])).toEqual([["ARS", 150000], ["USD", 750]]);
  });
  it("da un solo total general cuando todas las alternativas usan la misma moneda", () => {
    expect(totalesPorMoneda([alt("USD", 500), alt("USD", 250)]).map((g) => [g.moneda, g.total])).toEqual([["USD", 750]]);
    expect(totalesPorMoneda([alt("ARS", 10), alt(undefined, 5)]).map((g) => [g.moneda, g.total])).toEqual([["ARS", 15]]);
  });
  it("distingue el símbolo de pesos y de dólares", () => {
    expect(formatMonto(1500, "ARS")).toBe("$1.500,00");
    expect(formatMonto(1500, "USD")).toBe("US$ 1.500,00");
    expect(formatMonto(1500)).toBe("$1.500,00");
  });
});
