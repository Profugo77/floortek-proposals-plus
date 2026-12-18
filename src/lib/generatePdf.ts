import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Presupuesto, Moneda, Totales, calcularSubtotalItem, calcularTotales, formatMonto, normalizarMoneda, totalesPorMoneda } from "@/types/presupuesto";

const EMERALD = [0, 121, 107] as const;
const fmt = formatMonto;
const NOTA_USD = "Valores expresados en dólares estadounidenses (US$)";

/** Load an image - supports both base64 data URLs and regular URLs */
async function loadImageForPdf(url: string): Promise<string | null> {
  if (url.startsWith('data:')) {
    return url;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Load header image as base64 */
async function loadHeaderImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = "/header_pdf.png";
  });
}

/** Draw footer on current page */
function drawFooter(doc: jsPDF) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const footerH = 28;
  const footerY = pageH - footerH;

  doc.setFillColor(...EMERALD);
  doc.rect(0, footerY, pageW, footerH, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");

  const col1X = 15;
  let y = footerY + 5;
  doc.text("Munro", col1X, y);
  doc.setFont("helvetica", "normal");
  doc.text("Sivori 5180 – Munro – Bs As", col1X, y + 4);
  doc.text("(11) 4762 1872 / 0497", col1X, y + 8);
  doc.text("+54 9 11 2239 – 3653", col1X, y + 12);
  doc.text("info@floortek.com.ar", col1X, y + 16);

  const col2X = pageW / 2 + 10;
  doc.setFont("helvetica", "bold");
  doc.text("CABA", col2X, y);
  doc.setFont("helvetica", "normal");
  doc.text("Av. Cramer 2933 – CABA", col2X, y + 4);
  doc.text("(11) 4545 3335 – (11) 4543 8306", col2X, y + 8);
  doc.text("+54 9 11 2239 3653", col2X, y + 12);
  doc.text("info@floortek.com.ar", col2X, y + 16);

  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.3);
  doc.line(pageW / 2, footerY + 3, pageW / 2, pageH - 3);
}

interface ReferenceImageData {
  data: string;
  width: number;
  height: number;
}

/** Normaliza una imagen subida por el usuario y conserva su proporción para el PDF. */
async function loadReferenceImageForPdf(dataUrl: string): Promise<ReferenceImageData | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight) {
          resolve(null);
          return;
        }
        const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          data: canvas.toDataURL("image/jpeg", 0.9),
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/** Draw header with full-width image */
function drawHeader(doc: jsPDF, headerData: string | null, presupuesto?: Presupuesto) {
  const pageW = doc.internal.pageSize.getWidth();
  const headerH = 32;

  if (headerData) {
    doc.addImage(headerData, "PNG", 0, 0, pageW, headerH);
  } else {
    doc.setFillColor(...EMERALD);
    doc.rect(0, 0, pageW, headerH, "F");
  }

  if (presupuesto) {
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    const numText = `Presupuesto N° FT-${String(presupuesto.numero || 0).padStart(4, "0")}`;
    doc.text(numText, pageW - 15, 13, { align: "right" });
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    const [year, month, day] = presupuesto.fecha.split("-");
    doc.text(`Fecha: ${day}/${month}/${year}`, pageW - 15, 20, { align: "right" });
  }
}

/** Draw items table and return finalY */
function drawItemsTable(doc: jsPDF, items: Presupuesto["items"], startY: number, moneda?: Moneda): number {
  const tableData = items.map((item) => [
    item.producto_nombre,
    item.tipo === "material" ? "Material" : item.incluir_iva ? "Mano de Obra + IVA 21%" : "Mano de Obra",
    fmt(item.precio_unitario, moneda),
    item.cantidad.toString(),
    `${item.descuento}%`,
    fmt(calcularSubtotalItem(item), moneda),
  ]);

  autoTable(doc, {
    startY,
    head: [["Producto", "Tipo", "Precio Unit.", "Cant.", "Desc.", "Subtotal"]],
    body: tableData,
    headStyles: {
      fillColor: [EMERALD[0], EMERALD[1], EMERALD[2]] as [number, number, number],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 9,
    },
    bodyStyles: { fontSize: 8 },
    alternateRowStyles: { fillColor: [245, 250, 249] },
    columnStyles: {
      0: { cellWidth: 60 },
      2: { halign: "right" },
      3: { halign: "center" },
      4: { halign: "center" },
      5: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: 10, right: 10 },
  });

  return (doc as any).lastAutoTable.finalY;
}

/** Draw totals block and return finalY */
function drawTotals(doc: jsPDF, totales: Totales, startY: number, moneda?: Moneda): number {
  const pageW = doc.internal.pageSize.getWidth();
  const finalY = startY + 10;

  doc.setFillColor(...EMERALD);
  doc.rect(pageW - 90, finalY, 80, 4, "F");

  const totalsX = pageW - 85;
  const valX = pageW - 15;
  let tY = finalY + 12;

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(80, 80, 80);
  doc.text("Subtotal Materiales (neto):", totalsX, tY);
  doc.text(fmt(totales.subtotal_materiales, moneda), valX, tY, { align: "right" });
  tY += 7;
  doc.text("Subtotal Mano de Obra (neto):", totalsX, tY);
  doc.text(fmt(totales.subtotal_mano_obra, moneda), valX, tY, { align: "right" });
  tY += 7;
  doc.text("IVA (21%):", totalsX, tY);
  doc.text(fmt(totales.iva, moneda), valX, tY, { align: "right" });
  tY += 3;
  doc.setDrawColor(EMERALD[0], EMERALD[1], EMERALD[2]);
  doc.line(totalsX, tY, valX, tY);
  tY += 7;
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...EMERALD);
  doc.text("TOTAL:", totalsX, tY);
  doc.text(fmt(totales.total, moneda), valX, tY, { align: "right" });

  return tY;
}

function startReferencePage(doc: jsPDF, sectionTitle = "Referencias") {
  const pageW = doc.internal.pageSize.getWidth();
  doc.addPage();
  doc.setFillColor(...EMERALD);
  doc.rect(0, 0, pageW, 25, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(sectionTitle, pageW / 2, 16, { align: "center" });
  drawFooter(doc);
}

/** Agrega enlaces clicables e imágenes de referencia después de todas las fichas de productos. */
async function drawReferences(doc: jsPDF, presupuesto: Presupuesto) {
  const referencias = presupuesto.referencias || [];
  if (referencias.length === 0) return;

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const links = referencias.filter((referencia) => referencia.tipo === "link" && referencia.url);
  const imagenes = referencias.filter((referencia) => referencia.tipo === "imagen");

  if (links.length > 0) {
    startReferencePage(doc);
    let y = 42;
    doc.setTextColor(...EMERALD);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("Enlaces de referencia", 15, y);
    y += 13;

    for (const link of links) {
      const titulo = link.titulo || link.url!;
      const titleLines = doc.splitTextToSize(titulo, pageW - 30);
      doc.setFontSize(8);
      const urlLines = doc.splitTextToSize(link.url!, pageW - 30);
      const blockHeight = titleLines.length * 6 + urlLines.length * 4 + 12;

      if (y + blockHeight > pageH - 38) {
        startReferencePage(doc);
        y = 42;
      }

      doc.setTextColor(45, 45, 45);
      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.text(titleLines, 15, y);
      const urlY = y + titleLines.length * 6 + 2;
      doc.setTextColor(...EMERALD);
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.text(urlLines, 15, urlY);
      doc.link(15, urlY - 3, pageW - 30, urlLines.length * 4, { url: link.url! });
      y = urlY + urlLines.length * 4 + 10;
    }
  }

  for (const imagen of imagenes) {
    startReferencePage(doc);
    let y = 42;
    doc.setTextColor(...EMERALD);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    const titleLines = doc.splitTextToSize(imagen.titulo || "Imagen de referencia", pageW - 30);
    doc.text(titleLines, 15, y);
    y += titleLines.length * 7 + 5;

    if (!imagen.imagen_data) {
      throw new Error(`No se pudo incluir la imagen «${imagen.titulo}» en el PDF`);
    }
    const imageData = await loadReferenceImageForPdf(imagen.imagen_data);
    if (!imageData) {
      throw new Error(`No se pudo leer la imagen «${imagen.titulo}»`);
    }

    const maxWidth = pageW - 30;
    const maxHeight = pageH - 40 - y;
    const scale = Math.min(maxWidth / imageData.width, maxHeight / imageData.height);
    const width = imageData.width * scale;
    const height = imageData.height * scale;
    const x = (pageW - width) / 2;
    const imageY = y + Math.max(0, (maxHeight - height) / 2);
    doc.addImage(imageData.data, "JPEG", x, imageY, width, height);
  }
}

export async function generatePresupuestoPdf(presupuesto: Presupuesto) {
  const doc = new jsPDF();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  const headerData = await loadHeaderImage();

  drawHeader(doc, headerData, presupuesto);

  // Client info
  let y = 37;
  doc.setTextColor(0, 0, 0);
  doc.setFillColor(240, 240, 240);
  doc.rect(10, y - 5, pageW - 20, 22, "F");
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("DATOS DEL CLIENTE", 15, y + 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Cliente: ${presupuesto.cliente_nombre}`, 15, y + 9);
  doc.text(`Dirección: ${presupuesto.cliente_direccion}`, 95, y + 9);
  doc.text(`Tel: ${presupuesto.cliente_telefono}`, 15, y + 15);

  y = 72;

  const hasAlternativas = presupuesto.alternativas && presupuesto.alternativas.length > 0;

  if (hasAlternativas) {
    // Render each alternativa as a separate section
    for (let ai = 0; ai < presupuesto.alternativas!.length; ai++) {
      const alt = presupuesto.alternativas![ai];

      // Check if we need a new page
      if (ai > 0) {
        doc.addPage();
        drawHeader(doc, headerData, presupuesto);
        y = 37;
      }

      // Alternativa title
      doc.setFillColor(EMERALD[0], EMERALD[1], EMERALD[2]);
      doc.rect(10, y, pageW - 20, 8, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const altMoneda = normalizarMoneda(alt.moneda);
      doc.text(alt.nombre.toUpperCase(), 15, y + 6);
      if (altMoneda === "USD") {
        doc.setFontSize(8);
        doc.text("VALORES EN DÓLARES (US$)", pageW - 15, y + 5.5, { align: "right" });
      }
      y += 12;

      // Items table
      const tableEndY = drawItemsTable(doc, alt.items, y, altMoneda);

      // Totals for this alternativa
      const totalsEndY = drawTotals(doc, alt, tableEndY, altMoneda);
      y = totalsEndY + 15;
    }

    // Total general de todas las alternativas
    if (presupuesto.mostrarTotalGeneral && presupuesto.alternativas!.length > 1) {
      // Un total general por moneda: pesos y dólares nunca se suman entre sí.
      const grupos = totalesPorMoneda(presupuesto.alternativas!);

      for (const grandTotal of grupos) {
        // Check if we need a new page
        if (y + 60 > pageH - 48) {
          doc.addPage();
          drawHeader(doc, headerData, presupuesto);
          y = 37;
        }

        // Grand total header bar
        doc.setFillColor(30, 30, 30);
        doc.rect(10, y, pageW - 20, 8, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        const sufijo = grupos.length > 1 || grandTotal.moneda === "USD"
          ? (grandTotal.moneda === "USD" ? " EN DÓLARES (US$)" : " EN PESOS ($)")
          : "";
        doc.text(`TOTAL GENERAL${sufijo}`, 15, y + 6);
        y += 12;

        y = drawTotals(doc, grandTotal, y - 5, grandTotal.moneda) + 12;
      }
      y -= 12;
    }
  } else {
    // Single items list (no alternativas)
    const moneda = normalizarMoneda(presupuesto.moneda);
    if (moneda === "USD") {
      doc.setFontSize(9);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...EMERALD);
      doc.text(NOTA_USD, 10, y - 4);
    }
    const tableEndY = drawItemsTable(doc, presupuesto.items, y, moneda);
    // Se recalcula desde los ítems para que el PDF coincida siempre con la moneda del presupuesto.
    const totalsEndY = drawTotals(doc, calcularTotales(presupuesto.items), tableEndY, moneda);
    y = totalsEndY;
  }

  // Comments section
  let currentY = y + 12;
  if (presupuesto.comentarios) {
    // Check page space
    if (currentY + 20 > pageH - 38) {
      doc.addPage();
      currentY = 20;
    }
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(80, 80, 80);
    doc.text("COMENTARIOS:", 10, currentY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const lines = doc.splitTextToSize(presupuesto.comentarios, pageW - 20);
    doc.text(lines, 10, currentY + 6);
    currentY += 6 + lines.length * 4 + 8;
  }

  // Terms
  doc.setFontSize(7);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(130, 130, 130);
  const termsY = pageH - 38;
  doc.text("TÉRMINOS Y CONDICIONES:", 10, termsY);
  doc.text("• Presupuesto válido por 15 días. • Precios sujetos a cambios sin previo aviso.", 10, termsY + 5);
  doc.text("• Los plazos de entrega se confirman al momento de la compra. • Forma de pago a convenir.", 10, termsY + 9);

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawFooter(doc);
  }

  // Product catalog section (collect all items from alternativas or main, deduplicate by name)
  const allItems = hasAlternativas
    ? presupuesto.alternativas!.flatMap((a) => a.items.map((i) => ({ ...i, moneda: normalizarMoneda(a.moneda) })))
    : presupuesto.items.map((i) => ({ ...i, moneda: normalizarMoneda(presupuesto.moneda) }));

  const seenNames = new Set<string>();
  const catalogItems = allItems
    .filter((item) => {
      // Excluir items donde el usuario desactivó la imagen
      if (item.mostrar_imagen === false) return false;
      if (!(item.producto_imagen || item.producto_descripcion)) return false;
      if (seenNames.has(item.producto_nombre)) return false;
      seenNames.add(item.producto_nombre);
      return true;
    })
    .map((item) => {
      // Excluir imágenes de productos Pallmann (no mostrar imagen de piso)
      const nameL = item.producto_nombre.toLowerCase();
      if (nameL.includes("pallmann") || nameL.startsWith("pall x") || nameL.startsWith("pall ")) {
        return { ...item, producto_imagen: undefined };
      }
      return item;
    });

  if (catalogItems.length > 0) {
    for (let ci = 0; ci < catalogItems.length; ci++) {
      const item = catalogItems[ci];
      doc.addPage();

      doc.setFillColor(...EMERALD);
      doc.rect(0, 0, pageW, 25, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text("Detalle de Producto", pageW / 2, 16, { align: "center" });

      let catY = 35;

      doc.setTextColor(...EMERALD);
      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      const nameLines = doc.splitTextToSize(item.producto_nombre, pageW - 30);
      doc.text(nameLines, 15, catY + 8);
      catY += 8 + nameLines.length * 8 + 5;

      doc.setTextColor(60, 60, 60);
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text(`Precio: ${fmt(item.precio_unitario, item.moneda)} / unidad`, 15, catY);
      catY += 12;

      if (item.producto_imagen) {
        const imgData = await loadImageForPdf(item.producto_imagen);
        if (imgData) {
          const imgSize = 130;
          const imgX = (pageW - imgSize) / 2;
          doc.addImage(imgData, "JPEG", imgX, catY, imgSize, imgSize);
          catY += imgSize + 10;
        }
      }

      if (item.producto_descripcion) {
        if (catY + 30 > pageH - 35) {
          doc.addPage();
          catY = 20;
        }

        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        const descLines = doc.splitTextToSize(item.producto_descripcion, pageW - 40);
        const linesToShow = descLines.slice(0, 18);
        const boxH = 14 + linesToShow.length * 4.2;

        doc.setFillColor(50, 50, 50);
        doc.roundedRect(10, catY, pageW - 20, boxH, 3, 3, "F");

        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(255, 255, 255);
        doc.text("Características del producto", 18, catY + 9);

        doc.setFontSize(8.5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(230, 230, 230);
        doc.text(linesToShow, 18, catY + 16);
      }

      drawFooter(doc);
    }
  }

  await drawReferences(doc, presupuesto);

  const safeNombre = presupuesto.cliente_nombre.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ ]/g, "").trim().replace(/\s+/g, "_");
  doc.save(`FloorTek-FT-${String(presupuesto.numero || 0).padStart(4, "0")}-${safeNombre}.pdf`);
}
