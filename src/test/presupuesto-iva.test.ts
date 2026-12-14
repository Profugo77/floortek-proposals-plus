import { describe, expect, it } from "vitest";
import { calcularSubtotalItem, calcularTotales, PresupuestoItem } from "@/types/presupuesto";

const labor: PresupuestoItem = {
  id: "labor", producto_nombre: "Colocación", producto_imagen: null,
  tipo: "mano_obra", precio_unitario: 1000, cantidad: 1, descuento: 0, subtotal: 1000,
};

describe("IVA opcional en mano de obra", () => {
  it("no suma IVA por defecto ni con la casilla desactivada", () => {
    for (const item of [labor, { ...labor, incluir_iva: false }]) {
      expect(calcularTotales([item])).toEqual({ subtotal_materiales: 0, subtotal_mano_obra: 1000, iva: 0, total: 1000 });
      expect(calcularSubtotalItem(item)).toBe(1000);
    }
  });
  it("suma 21% al tildar Incluir IVA", () => {
    const item = { ...labor, incluir_iva: true };
    expect(calcularTotales([item])).toEqual({ subtotal_materiales: 0, subtotal_mano_obra: 1000, iva: 210, total: 1210 });
    expect(calcularSubtotalItem(item)).toBe(1210);
  });
  it("aplica cantidad y descuento antes de calcular el IVA", () => {
    const item = { ...labor, incluir_iva: true, cantidad: 3, descuento: 10 };
    expect(calcularTotales([item])).toEqual({ subtotal_materiales: 0, subtotal_mano_obra: 2700, iva: 567, total: 3267 });
    expect(calcularSubtotalItem(item)).toBe(3267);
  });
  it("mantiene el IVA incluido en materiales aunque el ítem conserve la casilla", () => {
    const item: PresupuestoItem = { ...labor, tipo: "material", precio_unitario: 1210, incluir_iva: true };
    expect(calcularTotales([item])).toEqual({ subtotal_materiales: 1000, subtotal_mano_obra: 0, iva: 210, total: 1210 });
    expect(calcularSubtotalItem(item)).toBe(1210);
  });
  it("combina materiales y mano de obra con y sin IVA sin duplicar impuestos", () => {
    expect(calcularTotales([
      { ...labor, tipo: "material", precio_unitario: 1210 },
      { ...labor, incluir_iva: true }, labor,
    ])).toEqual({ subtotal_materiales: 1000, subtotal_mano_obra: 2000, iva: 420, total: 3420 });
  });
});