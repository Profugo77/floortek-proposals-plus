export interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  precio: number;
  tipo: 'material' | 'mano_obra';
  imagen_url: string | null;
}

export interface PresupuestoItem {
  id: string;
  producto_nombre: string;
  producto_imagen: string | null;
  producto_descripcion?: string | null;
  tipo: 'material' | 'mano_obra';
  precio_unitario: number;
  cantidad: number;
  descuento: number;
  subtotal: number;
  mostrar_imagen?: boolean;
  incluir_iva?: boolean;
}

export interface Alternativa {
  id: string;
  nombre: string;
  orden: number;
  items: PresupuestoItem[];
  subtotal_materiales: number;
  subtotal_mano_obra: number;
  iva: number;
  total: number;
}

export interface Presupuesto {
  id?: string;
  numero?: number;
  cliente_nombre: string;
  cliente_direccion: string;
  cliente_telefono: string;
  fecha: string;
  items: PresupuestoItem[];
  alternativas?: Alternativa[];
  comentarios?: string;
  subtotal_materiales: number;
  subtotal_mano_obra: number;
  iva: number;
  total: number;
  mostrarTotalGeneral?: boolean;
}

export function calcularTotales(items: PresupuestoItem[]) {
  let netoMateriales = 0;
  let netoManoObra = 0;
  let ivaManoObra = 0;

  items.forEach(item => {
    const subtotalConDesc = item.precio_unitario * item.cantidad * (1 - item.descuento / 100);
    if (item.tipo === 'material') {
      // Precio YA incluye 21% IVA → neto = precio / 1.21
      netoMateriales += subtotalConDesc / 1.21;
    } else {
      // Mano de obra: precio neto; IVA adicional solo si se solicita.
      netoManoObra += subtotalConDesc;
      if (item.incluir_iva) ivaManoObra += subtotalConDesc * 0.21;
    }
  });

  const ivaTotal = netoMateriales * 0.21 + ivaManoObra;
  const total = netoMateriales + netoManoObra + ivaTotal;

  return {
    subtotal_materiales: Math.round(netoMateriales * 100) / 100,
    subtotal_mano_obra: Math.round(netoManoObra * 100) / 100,
    iva: Math.round(ivaTotal * 100) / 100,
    total: Math.round(total * 100) / 100,
  };
}

export function calcularSubtotalItem(item: Pick<PresupuestoItem, 'precio_unitario' | 'cantidad' | 'descuento'> & Partial<Pick<PresupuestoItem, 'tipo' | 'incluir_iva'>>) {
  const factorIva = item.tipo === 'mano_obra' && item.incluir_iva ? 1.21 : 1;
  return Math.round(item.precio_unitario * item.cantidad * (1 - item.descuento / 100) * factorIva * 100) / 100;
}
