import { describe, expect, it } from "vitest";
import { normalizarUrlReferencia, validarImagenReferencia } from "@/lib/referencias";

describe("referencias del presupuesto", () => {
  it("agrega https a un enlace escrito sin protocolo", () => {
    expect(normalizarUrlReferencia("tiendapisos.com/productos/roble")).toBe(
      "https://tiendapisos.com/productos/roble",
    );
  });

  it("conserva enlaces web completos", () => {
    expect(normalizarUrlReferencia("http://ejemplo.com/referencia")).toBe(
      "http://ejemplo.com/referencia",
    );
  });

  it("rechaza protocolos que no sean http o https", () => {
    expect(normalizarUrlReferencia("javascript:alert(1)")).toBeNull();
    expect(normalizarUrlReferencia("ftp://ejemplo.com/imagen")).toBeNull();
  });

  it("rechaza enlaces vacíos o inválidos", () => {
    expect(normalizarUrlReferencia("   ")).toBeNull();
    expect(normalizarUrlReferencia("https://")).toBeNull();
  });

  it("acepta JPG, PNG y WebP y rechaza otros archivos", () => {
    expect(validarImagenReferencia(new File(["imagen"], "referencia.png", { type: "image/png" }))).toBeNull();
    expect(validarImagenReferencia(new File(["imagen"], "referencia.webp", { type: "image/webp" }))).toBeNull();
    expect(validarImagenReferencia(new File(["texto"], "referencia.txt", { type: "text/plain" }))).toBe(
      "Usá imágenes JPG, PNG o WebP",
    );
  });
});
