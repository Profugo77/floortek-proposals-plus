import { useState, useEffect } from "react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Trash2, Package, Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parseCatalogoCSV, parseIndiceTiendapisosJSON, prepararImportacionCatalogo, TipoProductoCatalogo } from "@/lib/catalogo";

const PAGE_SIZE = 1000;

async function obtenerTodosLosProductos() {
  const todos: any[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("productos")
      .select("*")
      .order("nombre")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    todos.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return todos;
    from += data.length;
  }
}

const Productos = () => {
  const [productos, setProductos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importTipo, setImportTipo] = useState<TipoProductoCatalogo>("material");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchProductos = async () => {
    setLoading(true);
    try {
      setProductos(await obtenerTodosLosProductos());
    } catch {
      toast.error("No se pudo cargar el catálogo");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProductos();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    const esIndiceJSON = file.name.toLowerCase().endsWith(".json");
    if (esIndiceJSON && importTipo !== "material") {
      toast.error("El índice de TiendaPisos se importa como Materiales. Para colocación, usá un CSV");
      input.value = "";
      return;
    }
    const tipoArchivo: TipoProductoCatalogo = esIndiceJSON ? "material" : importTipo;

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = esIndiceJSON ? parseIndiceTiendapisosJSON(text) : parseCatalogoCSV(text, tipoArchivo);

      if (parsed.length === 0) {
        toast.error("No se encontraron ítems válidos en el archivo");
        return;
      }

      const existentes = await obtenerTodosLosProductos();
      const { rows, actualizados, nuevos } = prepararImportacionCatalogo(parsed, tipoArchivo, existentes);

      // Upsert por ID: actualiza precios y agrega nuevos ítems sin borrar el resto del catálogo.
      // Los datos no incluidos en el archivo (unidad, m²/caja e imagen) se conservan.
      for (let i = 0; i < rows.length; i += 50) {
        const batch = rows.slice(i, i + 50);
        const { error } = await supabase.from("productos").upsert(batch);
        if (error) throw error;
      }

      toast.success(`Catálogo actualizado: ${actualizados} actualizados y ${nuevos} nuevos`);
      await fetchProductos();
    } catch (err: any) {
      toast.error("Error al importar: " + (err.message || "Error desconocido"));
    } finally {
      setImporting(false);
      input.value = "";
    }
  };

  const deleteAll = async () => {
    if (!confirm("¿Estás seguro de eliminar todo el catálogo, incluidos materiales y colocación?")) return;
    await supabase.from("productos").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    toast.success("Productos eliminados");
    fetchProductos();
  };

  const filtered = productos.filter((p) =>
    p.nombre.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-6 space-y-6 max-w-5xl">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              Lista de Precios
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-3 items-end flex-wrap">
              <div className="w-64">
                <Label htmlFor="tipo-importacion" className="text-xs text-muted-foreground">Tipo de ítems del archivo</Label>
                <Select value={importTipo} onValueChange={(value) => setImportTipo(value as TipoProductoCatalogo)} disabled={importing}>
                  <SelectTrigger id="tipo-importacion">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="material">Materiales</SelectItem>
                    <SelectItem value="mano_obra">Colocación / Mano de Obra</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 min-w-[240px]">
                <Label htmlFor="archivo-catalogo" className="text-xs text-muted-foreground">Archivo CSV o índice JSON</Label>
                <Input
                  id="archivo-catalogo"
                  type="file"
                  accept=".csv,.json"
                  onChange={handleFileUpload}
                  disabled={importing}
                />
              </div>
              <Button variant="destructive" size="sm" onClick={deleteAll} className="gap-1">
                <Trash2 className="h-4 w-4" /> Limpiar todo
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Para colocación alcanza con un CSV con Nombre y Precio Pesos. Para materiales, podés usar el CSV de precios o el índice JSON de TiendaPisos. Cada carga actualiza los ítems con el mismo nombre y tipo, agrega los nuevos y conserva el resto del catálogo.
            </p>

            {importing && <p className="text-sm text-muted-foreground">Importando productos...</p>}

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar producto..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="text-sm text-muted-foreground">
              {productos.length} ítems cargados ({productos.filter((p) => p.tipo === "mano_obra").length} de colocación)
            </div>

            <div className="max-h-[500px] overflow-auto border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ítem</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Categoría</TableHead>
                    <TableHead className="w-32">m²/caja</TableHead>
                    <TableHead className="text-right">Precio</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        Cargando...
                      </TableCell>
                    </TableRow>
                  ) : filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        No hay productos. Importá un CSV para empezar.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.nombre}</TableCell>
                        <TableCell>{p.tipo === "mano_obra" ? "Colocación" : "Material"}</TableCell>
                        <TableCell className="text-muted-foreground">{p.categoria}</TableCell>
                        <TableCell>
                          {p.tipo === "material" ? (
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={p.m2_por_caja ?? ""}
                              placeholder="-"
                              className="h-8 text-sm"
                              onBlur={async (e) => {
                                const raw = e.target.value.trim();
                                const val = raw === "" ? null : parseFloat(raw);
                                if (val !== null && (isNaN(val) || val < 0)) return;
                                if ((p.m2_por_caja ?? null) === val) return;
                                const { error } = await supabase
                                  .from("productos")
                                  .update({ m2_por_caja: val })
                                  .eq("id", p.id);
                                if (error) {
                                  toast.error("No se pudo guardar");
                                } else {
                                  toast.success("m²/caja actualizado");
                                  setProductos((prev) =>
                                    prev.map((x) => (x.id === p.id ? { ...x, m2_por_caja: val } : x))
                                  );
                                }
                              }}
                            />
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          ${p.precio.toLocaleString("es-AR")}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default Productos;
