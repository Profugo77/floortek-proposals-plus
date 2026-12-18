import { describe, expect, it } from "vitest";
import { parseCatalogoCSV, parseIndiceTiendapisosJSON, prepararImportacionCatalogo } from "@/lib/catalogo";

describe("importación del catálogo", () => {
  it("lee una lista simple de colocación con precio en pesos", () => {
    const rows = parseCatalogoCSV(
      'Nombre,Precio Pesos\r\n"Colocación piso flotante","1.234,56"\r\n',
      "mano_obra",
    );
    expect(rows).toEqual([{
      nombre: "Colocación piso flotante",
      precio: 1234.56,
      categoria: "Colocación",
    }]);
  });

  it("mantiene la compatibilidad con la planilla de productos en dólares y pesos", () => {
    const rows = parseCatalogoCSV(
      ',Cotización,1415\n,Nombre,Precio USD,Precio Pesos\n,"Roble Tivoli",10,"25.000,00"\n',
      "material",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nombre: "Roble Tivoli", precio: 25000 });
  });

  it("actualiza el precio conservando el ID del producto existente", () => {
    const result = prepararImportacionCatalogo(
      [{ nombre: "Roble Tivoli", precio: 28000, categoria: "Pisos Flotantes" }],
      "material",
      [{ id: "producto-1", nombre: "  roble tivoli ", tipo: "material" }],
    );
    expect(result.actualizados).toBe(1);
    expect(result.nuevos).toBe(0);
    expect(result.rows[0]).toMatchObject({ id: "producto-1", precio: 28000, tipo: "material" });
  });

  it("no confunde una colocación con un material del mismo nombre", () => {
    const result = prepararImportacionCatalogo(
      [{ nombre: "Servicio Roble", precio: 5000, categoria: "Colocación" }],
      "mano_obra",
      [{ id: "material-1", nombre: "Servicio Roble", tipo: "material" }],
    );
    expect(result.actualizados).toBe(0);
    expect(result.nuevos).toBe(1);
    expect(result.rows[0].id).not.toBe("material-1");
    expect(result.rows[0].tipo).toBe("mano_obra");
  });

  it("usa el último precio si el archivo repite un ítem", () => {
    const result = prepararImportacionCatalogo([
      { nombre: "Zócalo Top Line", precio: 1000, categoria: "Zócalos" },
      { nombre: "zocalo top line", precio: 1200, categoria: "Zócalos" },
    ], "material", []);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].precio).toBe(1200);
  });

  it("lee nombre, precio y categoría del índice JSON de TiendaPisos", () => {
    const rows = parseIndiceTiendapisosJSON(JSON.stringify({
      formato: "floortek-indice-1",
      items: [
        { n: "Epsilon Snail Blanco", p: 50806, f: "Revestimientos", r: "Wall Panel" },
        { n: "Luxury White", p: 110885, f: "", r: "SPC Wall" },
        { n: "Sin precio", p: 0, f: "Pisos" },
      ],
    }));
    expect(rows).toEqual([
      { nombre: "Epsilon Snail Blanco", precio: 50806, categoria: "Revestimientos" },
      { nombre: "Luxury White", precio: 110885, categoria: "SPC Wall" },
    ]);
  });

  it("rechaza un JSON que no sea un índice compatible", () => {
    expect(() => parseIndiceTiendapisosJSON('{"items":[]}')).toThrow(
      "El JSON no es un índice compatible de TiendaPisos",
    );
  });
});
