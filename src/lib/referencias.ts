import { supabase } from "@/integrations/supabase/client";
import type { ReferenciaPresupuesto } from "@/types/presupuesto";

export const REFERENCIAS_BUCKET = "presupuesto-referencias";
export const REFERENCIA_MAX_BYTES = 10 * 1024 * 1024;
export const REFERENCIA_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Acepta URLs con o sin https:// y descarta protocolos que no sean web. */
export function normalizarUrlReferencia(valor: string): string | null {
  const limpio = valor.trim();
  if (!limpio) return null;

  const conProtocolo = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(limpio)
    ? limpio
    : `https://${limpio}`;

  try {
    const url = new URL(conProtocolo);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function validarImagenReferencia(archivo: File): string | null {
  if (!REFERENCIA_MIME_TYPES.includes(archivo.type as (typeof REFERENCIA_MIME_TYPES)[number])) {
    return "Usá imágenes JPG, PNG o WebP";
  }
  if (archivo.size > REFERENCIA_MAX_BYTES) {
    return "Cada imagen puede pesar hasta 10 MB";
  }
  return null;
}

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(blob);
  });
}

export function archivoReferenciaADataUrl(archivo: File): Promise<string> {
  return blobADataUrl(archivo);
}

/** Carga los metadatos y también las imágenes privadas para previsualizarlas e incluirlas en el PDF. */
export async function cargarReferencias(presupuestoId: string): Promise<ReferenciaPresupuesto[]> {
  const { data, error } = await supabase
    .from("presupuesto_referencias")
    .select("*")
    .eq("presupuesto_id", presupuestoId)
    .order("orden")
    .order("id");

  if (error) throw error;

  return Promise.all((data || []).map(async (row): Promise<ReferenciaPresupuesto> => {
    const referencia: ReferenciaPresupuesto = {
      id: row.id,
      tipo: row.tipo as "imagen" | "link",
      titulo: row.titulo,
      url: row.url || undefined,
      storage_path: row.storage_path || undefined,
    };

    if (referencia.tipo === "imagen" && referencia.storage_path) {
      const { data: archivo, error: archivoError } = await supabase.storage
        .from(REFERENCIAS_BUCKET)
        .download(referencia.storage_path);
      if (archivoError) throw new Error(`No se pudo cargar la imagen «${referencia.titulo}»`);
      referencia.imagen_data = await blobADataUrl(archivo);
    }

    return referencia;
  }));
}

/** Guarda nuevas imágenes en el bucket privado y sincroniza las referencias del presupuesto. */
export async function guardarReferencias(
  presupuestoId: string,
  referencias: ReferenciaPresupuesto[],
): Promise<void> {
  const { data: existentes, error: existentesError } = await supabase
    .from("presupuesto_referencias")
    .select("id, storage_path")
    .eq("presupuesto_id", presupuestoId);

  if (existentesError) throw existentesError;

  const rows: Array<{
    id: string;
    presupuesto_id: string;
    tipo: "imagen" | "link";
    titulo: string;
    url: string | null;
    storage_path: string | null;
    orden: number;
  }> = [];

  for (let index = 0; index < referencias.length; index += 1) {
    const referencia = referencias[index];

    if (referencia.tipo === "link") {
      const url = normalizarUrlReferencia(referencia.url || "");
      if (!url) throw new Error("Hay un enlace de referencia inválido");
      rows.push({
        id: referencia.id,
        presupuesto_id: presupuestoId,
        tipo: "link",
        titulo: referencia.titulo.trim() || new URL(url).hostname,
        url,
        storage_path: null,
        orden: index,
      });
      continue;
    }

    let storagePath = referencia.storage_path;
    if (referencia.archivo) {
      const invalido = validarImagenReferencia(referencia.archivo);
      if (invalido) throw new Error(invalido);

      const extension = referencia.archivo.type === "image/png"
        ? "png"
        : referencia.archivo.type === "image/webp"
          ? "webp"
          : "jpg";
      storagePath = `${presupuestoId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from(REFERENCIAS_BUCKET)
        .upload(storagePath, referencia.archivo, {
          contentType: referencia.archivo.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;
    }

    if (!storagePath) throw new Error("Falta el archivo de una imagen de referencia");
    rows.push({
      id: referencia.id,
      presupuesto_id: presupuestoId,
      tipo: "imagen",
      titulo: referencia.titulo.trim() || "Imagen de referencia",
      url: null,
      storage_path: storagePath,
      orden: index,
    });
  }

  if (rows.length > 0) {
    const { error: upsertError } = await supabase.from("presupuesto_referencias").upsert(rows);
    if (upsertError) throw upsertError;
  }

  const idsActuales = new Set(rows.map((row) => row.id));
  const idsAEliminar = (existentes || [])
    .map((row) => row.id)
    .filter((id) => !idsActuales.has(id));

  if (idsAEliminar.length > 0) {
    const { error: deleteError } = await supabase
      .from("presupuesto_referencias")
      .delete()
      .eq("presupuesto_id", presupuestoId)
      .in("id", idsAEliminar);
    if (deleteError) throw deleteError;
  }

  const rutasActuales = new Set(rows.map((row) => row.storage_path).filter(Boolean));
  const rutasAEliminar = (existentes || [])
    .map((row) => row.storage_path)
    .filter((path): path is string => !!path && !rutasActuales.has(path));

  if (rutasAEliminar.length > 0) {
    // La referencia ya quedó guardada; una limpieza fallida no debe impedir descargar el PDF.
    await supabase.storage.from(REFERENCIAS_BUCKET).remove(rutasAEliminar);
  }
}
