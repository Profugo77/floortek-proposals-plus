import type { Producto } from "@/types/presupuesto";

export type TipoProductoCatalogo = Producto["tipo"];

export interface ProductoCSV {
  nombre: string;
  precio: number;
  categoria: string;
}

export interface ProductoCatalogoExistente {
  id: string;
  nombre: string;
  tipo: string;
}

export interface ProductoImportacion extends ProductoCSV {
  id: string;
  tipo: TipoProductoCatalogo;
}

function categoriaPorNombre(nombre: string): string {
  const lower = nombre.toLowerCase();
  if (lower.includes("revestimiento") || lower.includes("decopanel")) return "Revestimientos";
  if (lower.includes("zócalo") || lower.includes("zocalo")) return "Zócalos";
  if (lower.includes("perfil")) return "Perfiles";
  if (lower.includes("adhesivo") || lower.includes("pegamento")) return "Adhesivos";
  if (lower.includes("piso flotante") || lower.includes("melamínico") || lower.includes("melaminico")) return "Pisos Flotantes";
  return "Pisos SPC/Vinílicos";
}

/** Lee tanto la planilla completa de precios como una lista simple Nombre,Precio Pesos. */
export function parseCatalogoCSV(text: string, tipo: TipoProductoCatalogo): ProductoCSV[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").filter((line) => line.trim());
  if (lines.length < 2) return [];

  const parseLine = (line: string): string[] => {
    const cols: string[] = [];
    let current = "";
    let inQuotes = false;
    for (const ch of line) {
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cols.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());
    return cols;
  };

  let dataStart = 0;
  let nameIdx = 0;
  let priceIdx = 1;
  for (let i = 0; i < Math.min(lines.length, 5); i += 1) {
    const cols = parseLine(lines[i]).map((col) => col.toLowerCase());
    const nIdx = cols.findIndex((col) => col === "nombre" || col === "producto" || col === "descripción" || col === "descripcion");
    if (nIdx >= 0) {
      nameIdx = nIdx;
      const pIdx = cols.findIndex((col) => col.includes("peso") || col.includes("ars") || col === "precio");
      priceIdx = pIdx >= 0 ? pIdx : cols.length - 1;
      dataStart = i + 1;
      break;
    }
  }

  const productos: ProductoCSV[] = [];
  for (let i = dataStart; i < lines.length; i += 1) {
    const cols = parseLine(lines[i]);
    const nombre = cols[nameIdx]?.trim();
    const precio = parseFloat(cols[priceIdx]?.replace(/\./g, "").replace(",", ".") || "0");
    if (nombre && precio > 0) {
      productos.push({
        nombre,
        precio,
        categoria: tipo === "mano_obra" ? "Colocación" : categoriaPorNombre(nombre),
      });
    }
  }
  return productos;
}

/** Lee el índice floortek-indice-1 descargado de TiendaPisos (n = nombre, p = precio ARS). */
export function parseIndiceTiendapisosJSON(text: string): ProductoCSV[] {
  let indice: { formato?: unknown; items?: unknown };
  try {
    indice = JSON.parse(text);
  } catch {
    throw new Error("El archivo JSON no tiene un formato válido");
  }

  if (indice?.formato !== "floortek-indice-1" || !Array.isArray(indice.items)) {
    throw new Error("El JSON no es un índice compatible de TiendaPisos");
  }

  return indice.items.flatMap((item: unknown): ProductoCSV[] => {
    if (!item || typeof item !== "object") return [];
    const fila = item as { n?: unknown; p?: unknown; f?: unknown; r?: unknown };
    const nombre = typeof fila.n === "string" ? fila.n.trim() : "";
    const precio = typeof fila.p === "number" ? fila.p : Number(fila.p);
    if (!nombre || !Number.isFinite(precio) || precio <= 0) return [];
    const categoria = [fila.f, fila.r]
      .find((valor) => typeof valor === "string" && valor.trim());
    return [{
      nombre,
      precio,
      categoria: typeof categoria === "string" ? categoria.trim() : categoriaPorNombre(nombre),
    }];
  });
}

function claveCatalogo(nombre: string, tipo: string): string {
  const nombreNormalizado = nombre
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
  return `${tipo === "mano_obra" ? "mano_obra" : "material"}:${nombreNormalizado}`;
}

/**
 * Conserva el ID de los ítems existentes para actualizarlos con upsert.
 * La clave incluye el tipo, así un mismo nombre puede existir como material y como colocación.
 */
export function prepararImportacionCatalogo(
  parsed: ProductoCSV[],
  tipo: TipoProductoCatalogo,
  existentes: ProductoCatalogoExistente[],
): { rows: ProductoImportacion[]; actualizados: number; nuevos: number } {
  const existentesPorClave = new Map(
    existentes.map((producto) => [claveCatalogo(producto.nombre, producto.tipo), producto]),
  );
  const unicos = new Map<string, ProductoCSV>();
  parsed.forEach((producto) => unicos.set(claveCatalogo(producto.nombre, tipo), producto));

  let actualizados = 0;
  let nuevos = 0;
  const rows = Array.from(unicos.values()).map((producto) => {
    const existente = existentesPorClave.get(claveCatalogo(producto.nombre, tipo));
    if (existente) actualizados += 1;
    else nuevos += 1;
    return {
      id: existente?.id || crypto.randomUUID(),
      nombre: producto.nombre,
      precio: producto.precio,
      categoria: producto.categoria,
      tipo,
    };
  });

  return { rows, actualizados, nuevos };
}
