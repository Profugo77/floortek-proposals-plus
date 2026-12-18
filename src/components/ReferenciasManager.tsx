import { useRef, useState } from "react";
import { Image as ImageIcon, Link2, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  archivoReferenciaADataUrl,
  normalizarUrlReferencia,
  validarImagenReferencia,
} from "@/lib/referencias";
import type { ReferenciaPresupuesto } from "@/types/presupuesto";

interface ReferenciasManagerProps {
  referencias: ReferenciaPresupuesto[];
  onChange: (referencias: ReferenciaPresupuesto[]) => void;
}

const ReferenciasManager = ({ referencias, onChange }: ReferenciasManagerProps) => {
  const inputImagenes = useRef<HTMLInputElement>(null);
  const [nuevoLink, setNuevoLink] = useState("");
  const [nuevoTitulo, setNuevoTitulo] = useState("");
  const [cargandoImagenes, setCargandoImagenes] = useState(false);

  const imagenes = referencias.filter((referencia) => referencia.tipo === "imagen");
  const links = referencias.filter((referencia) => referencia.tipo === "link");

  const agregarImagenes = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const archivos = Array.from(input.files || []);
    if (archivos.length === 0) return;

    const invalido = archivos.map(validarImagenReferencia).find(Boolean);
    if (invalido) {
      toast.error(invalido);
      input.value = "";
      return;
    }

    setCargandoImagenes(true);
    try {
      const nuevas = await Promise.all(archivos.map(async (archivo): Promise<ReferenciaPresupuesto> => ({
        id: crypto.randomUUID(),
        tipo: "imagen",
        titulo: archivo.name.replace(/\.[^.]+$/, ""),
        archivo,
        imagen_data: await archivoReferenciaADataUrl(archivo),
      })));
      onChange([...referencias, ...nuevas]);
    } catch {
      toast.error("No se pudieron leer las imágenes seleccionadas");
    } finally {
      setCargandoImagenes(false);
      input.value = "";
    }
  };

  const agregarLink = () => {
    const url = normalizarUrlReferencia(nuevoLink);
    if (!url) {
      toast.error("Ingresá un enlace válido, por ejemplo: https://www.ejemplo.com");
      return;
    }

    onChange([...referencias, {
      id: crypto.randomUUID(),
      tipo: "link",
      titulo: nuevoTitulo.trim() || new URL(url).hostname,
      url,
    }]);
    setNuevoLink("");
    setNuevoTitulo("");
  };

  const actualizarTitulo = (id: string, titulo: string) => {
    onChange(referencias.map((referencia) => referencia.id === id
      ? { ...referencia, titulo }
      : referencia));
  };

  const quitar = (id: string) => {
    onChange(referencias.filter((referencia) => referencia.id !== id));
  };

  return (
    <Card data-testid="referencias-presupuesto">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-primary" />
          Imágenes y links de referencia
        </CardTitle>
        <CardDescription>
          Se incluirán al final del PDF. Las imágenes se guardan de forma privada.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-3">
          <input
            ref={inputImagenes}
            id="referencias-imagenes"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={agregarImagenes}
            disabled={cargandoImagenes}
          />
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            onClick={() => inputImagenes.current?.click()}
            disabled={cargandoImagenes}
          >
            <Upload className="h-4 w-4" />
            {cargandoImagenes ? "Cargando imágenes..." : "Agregar imágenes"}
          </Button>
          <p className="text-xs text-muted-foreground">JPG, PNG o WebP, hasta 10 MB por imagen.</p>

          {imagenes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {imagenes.map((imagen) => (
                <div key={imagen.id} className="rounded-lg border bg-muted/20 p-3 space-y-3">
                  <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
                    {imagen.imagen_data && (
                      <img
                        src={imagen.imagen_data}
                        alt={imagen.titulo || "Imagen de referencia"}
                        className="h-full w-full object-contain"
                      />
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="absolute right-2 top-2 h-8 w-8"
                      onClick={() => quitar(imagen.id)}
                      aria-label={`Quitar imagen ${imagen.titulo}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div>
                    <Label htmlFor={`titulo-imagen-${imagen.id}`} className="text-xs text-muted-foreground">
                      Título de la imagen
                    </Label>
                    <Input
                      id={`titulo-imagen-${imagen.id}`}
                      value={imagen.titulo}
                      onChange={(event) => actualizarTitulo(imagen.id, event.target.value)}
                      placeholder="Ej.: Terminación de ambiente"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 border-t pt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="titulo-link-referencia" className="text-xs text-muted-foreground">
                Título del enlace (opcional)
              </Label>
              <Input
                id="titulo-link-referencia"
                value={nuevoTitulo}
                onChange={(event) => setNuevoTitulo(event.target.value)}
                placeholder="Ej.: Inspiración para el living"
              />
            </div>
            <div>
              <Label htmlFor="url-link-referencia" className="text-xs text-muted-foreground">
                Enlace de referencia
              </Label>
              <Input
                id="url-link-referencia"
                type="url"
                value={nuevoLink}
                onChange={(event) => setNuevoLink(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    agregarLink();
                  }
                }}
                placeholder="https://www.ejemplo.com"
              />
            </div>
          </div>
          <Button type="button" variant="outline" onClick={agregarLink} className="gap-2">
            <Plus className="h-4 w-4" />
            Agregar enlace
          </Button>

          {links.length > 0 && (
            <ul className="space-y-2">
              {links.map((link) => (
                <li key={link.id} className="flex items-center gap-3 rounded-md border px-3 py-2">
                  <Link2 className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{link.titulo}</p>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-xs text-primary underline underline-offset-2"
                    >
                      {link.url}
                    </a>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => quitar(link.id)}
                    aria-label={`Quitar enlace ${link.titulo}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default ReferenciasManager;
