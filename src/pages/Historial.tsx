import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { generatePresupuestoPdf } from "@/lib/generatePdf";
import { cargarReferencias } from "@/lib/referencias";
import { generateListaObraPdf } from "@/lib/generateListaObra";
import { PresupuestoItem, Alternativa, calcularTotales, formatMonto, normalizarMoneda } from "@/types/presupuesto";
import { inferirUnidad, Unidad } from "@/lib/unidades";
import UnidadesFaltantesDialog, {
  MaterialFaltante,
} from "@/components/UnidadesFaltantesDialog";
import M2PorCajaDialog, { PisoSinCajas } from "@/components/M2PorCajaDialog";
import { toast } from "sonner";
import { Search, FileDown, History, Pencil, ClipboardList } from "lucide-react";

interface PresupuestoRow {
  id: string;
  numero: number;
  cliente_nombre: string;
  cliente_direccion: string;
  cliente_telefono: string;
  fecha: string;
  comentarios: string;
  subtotal_materiales: number;
  subtotal_mano_obra: number;
  iva: number;
  total: number;
  total_usd: number;
  moneda: string;
  created_at: string;
}

/** Total del historial: pesos y dólares nunca se suman entre sí. */
const fmtTotal = (p: { total: number; total_usd: number }) => {
  const partes: string[] = [];
  if (p.total > 0 || !(p.total_usd > 0)) partes.push(formatMonto(p.total, "ARS"));
  if (p.total_usd > 0) partes.push(formatMonto(p.total_usd, "USD"));
  return partes;
};

const Historial = () => {
  const navigate = useNavigate();
  const [presupuestos, setPresupuestos] = useState<PresupuestoRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Estado del modal de unidades faltantes
  const [pendingObra, setPendingObra] = useState<{
    presupuesto: PresupuestoRow;
    items: PresupuestoItem[];
    unidadesConocidas: Record<string, string>;
    faltantes: MaterialFaltante[];
    m2PorCajaPorNombre: Record<string, number>;
  } | null>(null);

  // Modal para pedir m²/caja cuando el scraping no lo detectó
  const [pendingCajas, setPendingCajas] = useState<{
    presupuesto: PresupuestoRow;
    items: PresupuestoItem[];
    unidadesPorNombre: Record<string, string>;
    m2PorCajaPorNombre: Record<string, number>;
    pisosFaltantes: PisoSinCajas[];
  } | null>(null);

  useEffect(() => {
    loadPresupuestos();
  }, []);

  const loadPresupuestos = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("presupuestos")
      .select("*")
      .order("numero", { ascending: false });

    if (data) setPresupuestos(data);
    if (error) toast.error("Error al cargar historial");
    setLoading(false);
  };

  const loadFullPresupuesto = async (p: PresupuestoRow, incluirReferencias = true) => {
    // Load alternativas
    const { data: altsData } = await supabase
      .from("presupuesto_alternativas")
      .select("*")
      .eq("presupuesto_id", p.id)
      .order("orden");

    // Load all items
    const { data: itemsData } = await supabase
      .from("presupuesto_items")
      .select("*")
      .eq("presupuesto_id", p.id);

    if (!itemsData) {
      toast.error("No se pudieron cargar los ítems");
      return null;
    }

    const referencias = incluirReferencias ? await cargarReferencias(p.id) : [];

    const mapItem = (i: any): PresupuestoItem => ({
      id: i.id,
      producto_nombre: i.producto_nombre,
      producto_imagen: i.producto_imagen,
      tipo: i.tipo as "material" | "mano_obra",
      precio_unitario: i.precio_unitario,
      cantidad: i.cantidad,
      descuento: i.descuento,
      subtotal: i.subtotal,
      incluir_iva: i.incluir_iva === true,
    });

    if (altsData && altsData.length > 0) {
      const alternativas: Alternativa[] = altsData.map((alt) => {
        const altItems = itemsData
          .filter((i) => i.alternativa_id === alt.id)
          .map(mapItem);
        const totales = calcularTotales(altItems);
        return {
          id: alt.id,
          nombre: alt.nombre,
          orden: alt.orden,
          moneda: normalizarMoneda(alt.moneda),
          items: altItems,
          ...totales,
        };
      });
      return { items: [], alternativas, referencias };
    } else {
      return { items: itemsData.map(mapItem), alternativas: [], referencias };
    }
  };

  const editarPresupuesto = async (p: PresupuestoRow) => {
    try {
      const result = await loadFullPresupuesto(p);
      if (!result) return;

      navigate("/", {
        state: {
          editPresupuesto: {
            id: p.id,
            numero: p.numero,
            cliente_nombre: p.cliente_nombre,
            cliente_direccion: p.cliente_direccion,
            cliente_telefono: p.cliente_telefono,
            comentarios: p.comentarios,
            fecha: p.fecha,
            moneda: normalizarMoneda(p.moneda),
            ...result,
          },
        },
      });
    } catch (error: any) {
      toast.error(error.message || "No se pudo abrir el presupuesto");
    }
  };

  const regenerarPdf = async (p: PresupuestoRow) => {
    try {
      const result = await loadFullPresupuesto(p);
      if (!result) return;

      await generatePresupuestoPdf({
        ...p,
        moneda: normalizarMoneda(p.moneda),
        items: result.items,
        alternativas: result.alternativas.length > 0 ? result.alternativas : undefined,
        referencias: result.referencias,
      });

      toast.success("PDF regenerado");
    } catch (error: any) {
      toast.error(error.message || "No se pudo regenerar el PDF");
    }
  };

  /** Genera el PDF efectivamente, dado un mapa nombre->unidad ya completo. */
  const ejecutarGenerarObra = async (
    p: PresupuestoRow,
    items: PresupuestoItem[],
    unidadesPorNombre: Record<string, string>,
    m2PorCajaPorNombre: Record<string, number> = {}
  ) => {
    try {
      // Enriquecer m²/caja faltantes para pisos en m² (presupuestos viejos)
      const pisosSinCajas = Object.entries(unidadesPorNombre)
        .filter(([nombre, u]) => (u === "m²" || u === "m2") && !m2PorCajaPorNombre[nombre.trim()])
        .map(([nombre]) => nombre);

      if (pisosSinCajas.length > 0) {
        const toastId = toast.loading(`Buscando m²/caja en tiendapisos para ${pisosSinCajas.length} producto(s)...`);
        const enriquecidos: Record<string, number> = {};
        await Promise.all(
          pisosSinCajas.map(async (nombre) => {
            try {
              const { data } = await supabase.functions.invoke("enriquecer-producto", {
                body: { nombre },
              });
              if (data?.m2_por_caja) {
                enriquecidos[nombre.trim()] = Number(data.m2_por_caja);
                await supabase
                  .from("productos")
                  .update({ m2_por_caja: data.m2_por_caja })
                  .eq("nombre", nombre)
                  .eq("tipo", "material");
              }
            } catch {
              /* noop */
            }
          })
        );
        toast.dismiss(toastId);
        Object.assign(m2PorCajaPorNombre, enriquecidos);

        // Si después del scraping siguen faltando, abrir modal manual
        const aunFaltantes = pisosSinCajas.filter((n) => !m2PorCajaPorNombre[n.trim()]);
        if (aunFaltantes.length > 0) {
          // Calcular cantidades totales por nombre
          const cantidadPorNombre: Record<string, number> = {};
          items
            .filter((i) => i.tipo === "material")
            .forEach((i) => {
              const k = i.producto_nombre.trim();
              cantidadPorNombre[k] = (cantidadPorNombre[k] || 0) + (Number(i.cantidad) || 0);
            });

          setPendingCajas({
            presupuesto: p,
            items,
            unidadesPorNombre,
            m2PorCajaPorNombre,
            pisosFaltantes: aunFaltantes.map((n) => ({
              nombre: n,
              cantidadM2: Math.round((cantidadPorNombre[n.trim()] || 0) * 100) / 100,
            })),
          });
          return;
        }
      }

      generateListaObraPdf({
        numero: p.numero,
        cliente_nombre: p.cliente_nombre,
        cliente_direccion: p.cliente_direccion,
        fecha: p.fecha,
        items,
        unidadesPorNombre,
        m2PorCajaPorNombre,
      });
      toast.success("Lista de obra generada");
    } catch (e: any) {
      toast.error(e.message || "Error al generar lista");
    }
  };

  /** Callback del modal de m²/caja: persiste valores y genera el PDF. */
  const handleConfirmCajas = async (valores: Record<string, number>) => {
    if (!pendingCajas) return;
    const { presupuesto, items, unidadesPorNombre, m2PorCajaPorNombre } = pendingCajas;

    // Persistir en productos
    await Promise.all(
      Object.entries(valores).map(async ([nombre, val]) => {
        await supabase
          .from("productos")
          .update({ m2_por_caja: val })
          .eq("nombre", nombre)
          .eq("tipo", "material");
      })
    );

    const merged = { ...m2PorCajaPorNombre };
    Object.entries(valores).forEach(([nombre, val]) => {
      merged[nombre.trim()] = val;
    });

    setPendingCajas(null);

    generateListaObraPdf({
      numero: presupuesto.numero,
      cliente_nombre: presupuesto.cliente_nombre,
      cliente_direccion: presupuesto.cliente_direccion,
      fecha: presupuesto.fecha,
      items,
      unidadesPorNombre,
      m2PorCajaPorNombre: merged,
    });
    toast.success("Lista de obra generada");
  };

  const generarListaObra = async (p: PresupuestoRow) => {
    const result = await loadFullPresupuesto(p, false);
    if (!result) return;

    const allItems =
      result.alternativas.length > 0
        ? result.alternativas.flatMap((a) => a.items)
        : result.items;

    const materiales = allItems.filter((i) => i.tipo === "material");
    if (materiales.length === 0) {
      toast.error("Este presupuesto no tiene materiales");
      return;
    }

    // Nombres únicos
    const nombresUnicos = Array.from(
      new Set(materiales.map((m) => m.producto_nombre.trim()))
    );

    // 1) Buscar unidades guardadas en productos
    const { data: productos } = await supabase
      .from("productos")
      .select("nombre, unidad, m2_por_caja")
      .in("nombre", nombresUnicos);

    const unidadesGuardadas: Record<string, string> = {};
    const m2PorCajaPorNombre: Record<string, number> = {};
    (productos || []).forEach((pr: any) => {
      if (pr.unidad) unidadesGuardadas[pr.nombre.trim()] = pr.unidad;
      if (pr.m2_por_caja) m2PorCajaPorNombre[pr.nombre.trim()] = Number(pr.m2_por_caja);
    });

    // 2) Resolver: guardada → inferida → faltante
    const unidadesResueltas: Record<string, string> = {};
    const faltantes: MaterialFaltante[] = [];

    nombresUnicos.forEach((nombre) => {
      const guardada = unidadesGuardadas[nombre];
      if (guardada) {
        unidadesResueltas[nombre] = guardada;
        return;
      }
      const inferida = inferirUnidad(nombre);
      if (inferida) {
        unidadesResueltas[nombre] = inferida;
        return;
      }
      // Sumar cantidades para mostrar
      const cantidad = materiales
        .filter((m) => m.producto_nombre.trim() === nombre)
        .reduce((acc, m) => acc + (Number(m.cantidad) || 0), 0);
      faltantes.push({ nombre, cantidad });
    });

    // 3) Si hay faltantes, abrir modal; sino generar directo
    if (faltantes.length > 0) {
      setPendingObra({
        presupuesto: p,
        items: allItems,
        unidadesConocidas: unidadesResueltas,
        faltantes,
        m2PorCajaPorNombre,
      });
      return;
    }

    ejecutarGenerarObra(p, allItems, unidadesResueltas, m2PorCajaPorNombre);
  };

  /** Callback del modal: persiste unidades y genera el PDF. */
  const handleConfirmUnidades = async (
    elegidas: Record<string, Unidad>
  ) => {
    if (!pendingObra) return;
    const { presupuesto, items, unidadesConocidas, faltantes, m2PorCajaPorNombre } = pendingObra;

    // Persistir unidades elegidas en productos (upsert por nombre)
    await Promise.all(
      faltantes.map(async (f) => {
        const u = elegidas[f.nombre];
        if (!u) return;
        await supabase
          .from("productos")
          .update({ unidad: u })
          .eq("nombre", f.nombre);
      })
    );

    const completo: Record<string, string> = { ...unidadesConocidas };
    faltantes.forEach((f) => {
      if (elegidas[f.nombre]) completo[f.nombre] = elegidas[f.nombre];
    });

    setPendingObra(null);
    ejecutarGenerarObra(presupuesto, items, completo, m2PorCajaPorNombre);
  };

  const filtered = presupuestos.filter(
    (p) =>
      p.cliente_nombre.toLowerCase().includes(search.toLowerCase()) ||
      `FT-${String(p.numero).padStart(4, "0")}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-6 max-w-5xl">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-primary" />
              Historial de Presupuestos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por cliente o número..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {loading ? (
              <div className="text-center py-8 text-muted-foreground">Cargando...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No hay presupuestos guardados
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-primary text-primary-foreground">
                      <th className="px-3 py-2 text-left rounded-tl-md">N°</th>
                      <th className="px-3 py-2 text-left">Fecha</th>
                      <th className="px-3 py-2 text-left">Cliente</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-center rounded-tr-md">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => (
                      <tr key={p.id} className="border-b hover:bg-muted/50 transition-colors">
                        <td className="px-3 py-3 font-mono font-semibold text-primary">
                          FT-{String(p.numero).padStart(4, "0")}
                        </td>
                        <td className="px-3 py-3">
                          {new Date(p.fecha).toLocaleDateString("es-AR")}
                        </td>
                        <td className="px-3 py-3">{p.cliente_nombre}</td>
                        <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">
                          {fmtTotal(p).map((t) => (
                            <div key={t}>{t}</div>
                          ))}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => editarPresupuesto(p)}
                              className="gap-1 text-primary"
                            >
                              <Pencil className="h-4 w-4" />
                              Editar
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => regenerarPdf(p)}
                              className="gap-1 text-primary"
                            >
                              <FileDown className="h-4 w-4" />
                              PDF
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => generarListaObra(p)}
                              className="gap-1 text-primary"
                              title="Lista de obra: checklist + hojas A4 por material"
                            >
                              <ClipboardList className="h-4 w-4" />
                              Obra
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <M2PorCajaDialog
        open={!!pendingCajas}
        pisos={pendingCajas?.pisosFaltantes || []}
        onCancel={() => setPendingCajas(null)}
        onConfirm={handleConfirmCajas}
      />

      <UnidadesFaltantesDialog
        open={!!pendingObra}
        materiales={pendingObra?.faltantes || []}
        onCancel={() => setPendingObra(null)}
        onConfirm={handleConfirmUnidades}
      />
    </div>
  );
};

export default Historial;
