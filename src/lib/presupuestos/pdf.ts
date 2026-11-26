import { formatMonto } from "@/lib/montos-input";
import { CANALES_PAGO, CANAL_PAGO_LABEL, type Moneda } from "./canal-pago";
import {
  margenPresupuesto,
  repartoPorCanal,
  resumenPresupuesto,
  totalesPorSector,
  type SectorConLineas,
} from "./importes";

/**
 * PDF del presupuesto por sectores (cliente o interno), con jsPDF.
 *
 * Portado del generador viejo: mismo masthead, mismos términos y condiciones,
 * pero ahora recorre sectores/líneas y respeta la moneda de cada línea. Los
 * TOTALES no se recalculan acá: llegan del servidor (`totales`), que es la
 * fuente de verdad. Lo que sí se calcula en el cliente (subtotales de sector,
 * costo y margen del PDF interno) usa las mismas funciones que el editor.
 *
 * jsPDF se importa dinámicamente para no cargarlo hasta que se pide el PDF.
 */

export type LineaPdf = {
  item: string;
  descripcion: string | null;
  cantidad: number;
  costoUnitario: number;
  precioUnitario: number;
  moneda: string;
  canalPago: string;
  deshabilitado: boolean;
};

export type SectorPdf = {
  id: string;
  nombre: string;
  grupoOpcion: string | null;
  elegido: boolean;
  lineas: LineaPdf[];
};

export type DatosPdf = {
  evento: string;
  cliente: string;
  empresa: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  validez: number;
  presupuestoNro: string | null;
  formaPago: string | null;
  sectores: SectorPdf[];
  /** Totales vigentes calculados por el servidor ("1234.50"). */
  totales: { ARS: string; USD: string };
};

const moneda = (m: string): Moneda => (m === "USD" ? "USD" : "ARS");
const fmt = (v: number, m: Moneda) => formatMonto(v, m, { decimales: true });

function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : iso;
}

export async function generarPdfPresupuesto(datos: DatosPdf, modo: "cliente" | "interno"): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const esInterno = modo === "interno";
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const PW = doc.internal.pageSize.getWidth();
  const PH = doc.internal.pageSize.getHeight();
  const M = 18;
  const R = PW - M;
  const CW = R - M;
  const limite = PH - 24;

  const clip = (text: string, maxW: number, font = "normal") => {
    if (!text) return "—";
    doc.setFont("helvetica", font);
    if (doc.getTextWidth(text) <= maxW) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(t + "…") > maxW) t = t.slice(0, -1);
    return t + "…";
  };

  let pagina = 1;
  let y = 0;

  const pie = () => {
    const fy = PH - 14;
    doc.setDrawColor(200, 200, 200);
    doc.setLineWidth(0.25);
    doc.line(M, fy, R, fy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(140, 140, 140);
    doc.text(
      esInterno
        ? "DOCUMENTO INTERNO · NO ENVIAR AL CLIENTE"
        : "Presupuesto generado electrónicamente · Válido por el plazo indicado · Documento no vinculante hasta confirmación",
      PW / 2,
      fy + 4,
      { align: "center" }
    );
    doc.text(`Pág. ${pagina}`, R, fy + 4, { align: "right" });
  };

  const nuevaPagina = (yInicial = 20) => {
    pie();
    doc.addPage();
    pagina++;
    y = yInicial;
  };

  // ── Masthead ──
  const titulo = esInterno ? "PRESUPUESTO INTERNO" : "PRESUPUESTO";
  doc.setTextColor(22, 22, 22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(25);
  doc.text("HC", M, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(155, 155, 155);
  doc.setCharSpace(1.8);
  doc.text("HERMANAS CARADONTI", M, 32);
  doc.setCharSpace(0);

  // Con setCharSpace, align:"right" no cuenta el espaciado: se ancla a la izquierda.
  doc.setFontSize(8);
  doc.setCharSpace(2);
  const anchoTitulo = doc.getTextWidth(titulo) + 2 * titulo.length;
  doc.text(titulo, R - anchoTitulo, 20);
  doc.setCharSpace(0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(22, 22, 22);
  doc.text(`N° ${datos.presupuestoNro || "—"}`, R, 27, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(120, 120, 120);
  doc.text(fechaLarga(datos.fecha), R, 32.5, { align: "right" });
  doc.setDrawColor(212, 212, 212);
  doc.setLineWidth(0.4);
  doc.line(M, 40, R, 40);

  // ── Datos ──
  y = 53;
  const campo = (label: string, valor: string, x: number, maxW: number) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(150, 150, 150);
    doc.setCharSpace(0.8);
    doc.text(label.toUpperCase(), x, y);
    doc.setCharSpace(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(28, 28, 28);
    doc.text(clip(valor || "—", maxW, "bold"), x, y + 5.5);
  };
  const col2 = M + CW * 0.52;
  const colW = CW * 0.46;
  campo("Empresa", datos.empresa ?? "", M, colW);
  campo("Cliente", datos.cliente, col2, colW);
  y += 15;
  campo("Evento", datos.evento, M, colW);
  campo("Validez", `${datos.validez} días`, col2, colW);
  y += 15;
  campo("Forma de pago", datos.formaPago ?? "", M, CW);
  y += 21;

  // ── Tabla por sectores ──
  const filaH = 9.5;
  const xConcepto = M + 2;
  const xCant = esInterno ? M + CW * 0.44 : M + CW * 0.58;
  const xCosto = M + CW * 0.6;
  const xPrecio = M + CW * 0.78;
  const xSubt = R - 2;
  const anchoConcepto = xCant - xConcepto - 8;

  const encabezadoTabla = () => {
    doc.setDrawColor(30, 30, 30);
    doc.setLineWidth(0.5);
    doc.line(M, y, R, y);
    y += 5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(135, 135, 135);
    // Sin charSpace: con letter-spacing, align:"right" se pasa del borde.
    doc.text("CONCEPTO", xConcepto, y);
    doc.text("CANT.", xCant, y, { align: "right" });
    if (esInterno) doc.text("COSTO U.", xCosto, y, { align: "right" });
    doc.text(esInterno ? "PRECIO U." : "P. UNITARIO", xPrecio, y, { align: "right" });
    doc.text("SUBTOTAL", xSubt, y, { align: "right" });
    y += 3.5;
    doc.setDrawColor(226, 226, 226);
    doc.setLineWidth(0.3);
    doc.line(M, y, R, y);
    y += 3;
  };

  const asegurar = (alto: number, conEncabezado: boolean) => {
    if (y + alto > limite) {
      nuevaPagina(16);
      if (conEncabezado) encabezadoTabla();
    }
  };

  encabezadoTabla();

  const sectoresConLineas = datos.sectores
    .map((s) => ({ ...s, lineas: s.lineas.filter((l) => !l.deshabilitado) }))
    .filter((s) => s.lineas.length > 0);

  for (const sector of sectoresConLineas) {
    asegurar(filaH * 2, true);
    // Título de sector
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(22, 22, 22);
    let tituloSector = sector.nombre.toUpperCase();
    if (sector.grupoOpcion) {
      tituloSector += `  ·  ALTERNATIVA ${sector.grupoOpcion.toUpperCase()}${sector.elegido ? " (ELEGIDA)" : ""}`;
    }
    doc.text(clip(tituloSector, CW - 4, "bold"), xConcepto, y + 5.5);
    y += 8;

    for (const linea of sector.lineas) {
      asegurar(filaH, true);
      const m = moneda(linea.moneda);
      // Mismo redondeo por línea que el servidor (a centavos).
      const subtotal = Math.round(linea.cantidad * linea.precioUnitario * 100) / 100;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(40, 40, 40);
      doc.text(clip(linea.item, anchoConcepto), xConcepto, y + 5.5);
      doc.setTextColor(95, 95, 95);
      doc.text(String(linea.cantidad).replace(".", ","), xCant, y + 5.5, { align: "right" });
      if (esInterno) {
        doc.setTextColor(150, 150, 150);
        doc.text(fmt(linea.costoUnitario, m), xCosto, y + 5.5, { align: "right" });
      }
      doc.setTextColor(95, 95, 95);
      doc.text(fmt(linea.precioUnitario, m), xPrecio, y + 5.5, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.setTextColor(28, 28, 28);
      doc.text(fmt(subtotal, m), xSubt, y + 5.5, { align: "right" });
      y += filaH;
      doc.setDrawColor(237, 237, 237);
      doc.setLineWidth(0.2);
      doc.line(M, y, R, y);
    }
    y += 2;
  }

  if (sectoresConLineas.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.setTextColor(120, 120, 120);
    doc.text("Sin ítems cargados.", xConcepto, y + 5.5);
    y += filaH;
  }

  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.4);
  doc.line(M, y + 1, R, y + 1);
  y += 7;

  // ── Totales (del servidor, por moneda) ──
  const ars = Number(datos.totales.ARS);
  const usd = Number(datos.totales.USD);
  const filasTotal: Array<[string, number, Moneda]> = [];
  if (ars > 0 || usd === 0) filasTotal.push(["TOTAL ARS", ars, "ARS"]);
  if (usd > 0) filasTotal.push(["TOTAL USD", usd, "USD"]);

  const paraCalculo: SectorConLineas[] = datos.sectores.map((s) => ({
    id: s.id,
    nombre: s.nombre,
    grupoOpcion: s.grupoOpcion,
    elegido: s.elegido,
    lineas: s.lineas.map((l) => ({ ...l, moneda: moneda(l.moneda) })),
  }));
  const porSector = totalesPorSector(paraCalculo);
  const resumen = resumenPresupuesto(porSector);
  const gruposSinElegir = resumen.grupos.filter((g) => !g.opciones.some((o) => o.elegido));

  asegurar(filasTotal.length * 18 + 10, false);
  const anchoTotal = 92;
  const xTotal = R - anchoTotal;
  for (const [label, valor, m] of filasTotal) {
    doc.setFillColor(245, 245, 245);
    doc.roundedRect(xTotal, y, anchoTotal, 15, 2, 2, "F");
    doc.setDrawColor(24, 24, 24);
    doc.setLineWidth(0.6);
    doc.line(xTotal, y, xTotal + anchoTotal, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.setCharSpace(1.2);
    doc.text(label, xTotal + 6, y + 9.5);
    doc.setCharSpace(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(22, 22, 22);
    doc.text(fmt(valor, m), R - 6, y + 9.7, { align: "right" });
    y += 18;
  }
  if (ars > 0 && usd > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text("Los importes en pesos y en dólares se abonan por separado.", R, y, { align: "right" });
    y += 6;
  }

  // ── Alternativas ──
  if (resumen.hayOpciones) {
    asegurar(14, false);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 80);
    doc.text("ALTERNATIVAS", M, y + 4);
    y += 9;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const grupo of resumen.grupos) {
      for (const op of grupo.opciones) {
        asegurar(7, false);
        doc.setTextColor(op.elegido ? 22 : 90, op.elegido ? 22 : 90, op.elegido ? 22 : 90);
        doc.text(clip(`${grupo.grupo}: ${op.nombre}${op.elegido ? " (elegida)" : ""}`, CW * 0.55), M + 2, y + 4);
        const partes: string[] = [];
        if (op.totalConBase.ARS !== 0 || op.totalConBase.USD === 0) partes.push(fmt(op.totalConBase.ARS, "ARS"));
        if (op.totalConBase.USD !== 0) partes.push(fmt(op.totalConBase.USD, "USD"));
        doc.text(`Total con esta opción: ${partes.join(" + ")}`, R - 2, y + 4, { align: "right" });
        y += 7;
      }
    }
    if (gruposSinElegir.length) {
      asegurar(7, false);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(120, 120, 120);
      doc.text("El total no incluye las alternativas todavía sin elegir.", M + 2, y + 4);
      y += 8;
    }
  }

  // ── Análisis interno ──
  if (esInterno) {
    const margen = margenPresupuesto(porSector);
    const reparto = repartoPorCanal(paraCalculo);
    asegurar(40, false);
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.line(M, y, R, y);
    y += 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 80);
    doc.text("ANÁLISIS INTERNO", M, y + 4);
    y += 10;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(60, 60, 60);
    const fila = (label: string, valor: string) => {
      asegurar(7, false);
      doc.text(label, M + 2, y + 4);
      doc.text(valor, R - 2, y + 4, { align: "right" });
      y += 7;
    };
    // ARS y USD por separado; si una moneda está en cero no se muestra.
    const ambas = (m: { ARS: number; USD: number }) => {
      const partes: string[] = [];
      if (m.ARS !== 0 || m.USD === 0) partes.push(fmt(m.ARS, "ARS"));
      if (m.USD !== 0) partes.push(fmt(m.USD, "USD"));
      return partes.join(" + ");
    };
    fila("Costo HC vigente", ambas(margen.costo));
    fila("Precio al cliente vigente", ambas(margen.cliente));
    fila(
      `Margen${margen.margenPct === null ? "" : ` (${margen.margenPct.toFixed(0)}% en ARS)`}`,
      ambas(margen.margen)
    );
    y += 2;
    for (const canal of CANALES_PAGO) {
      const m = reparto[canal];
      if (m.ARS === 0 && m.USD === 0) continue;
      fila(`A pagar a proveedores · ${CANAL_PAGO_LABEL[canal]}`, ambas(m));
    }
  }

  // ── Términos y condiciones (solo cliente) ──
  if (!esInterno) {
    const lh = 4.5;
    const asegurarTexto = (alto: number) => {
      if (y + alto > PH - 18) nuevaPagina(20);
    };
    const tituloSeccion = (t: string) => {
      asegurarTexto(11);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.8);
      doc.setTextColor(20, 20, 20);
      doc.text(t, M, y);
      y += lh + 2;
    };
    const vineta = (t: string) => {
      doc.setFontSize(8);
      (doc.splitTextToSize(t, CW - 6) as string[]).forEach((linea, i) => {
        asegurarTexto(lh);
        if (i === 0) {
          doc.setFont("helvetica", "bold");
          doc.setTextColor(150, 150, 150);
          doc.text("•", M + 1.5, y);
        }
        doc.setFont("helvetica", "normal");
        doc.setTextColor(70, 70, 70);
        doc.text(linea, M + 6, y);
        y += lh;
      });
    };

    nuevaPagina(22);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(20, 20, 20);
    doc.text("Términos y condiciones", M, y);
    y += 3;
    doc.setDrawColor(30, 30, 30);
    doc.setLineWidth(0.5);
    doc.line(M, y, R, y);
    y += 9;

    tituloSeccion("NOTA IMPORTANTE");
    vineta("En el caso de posponerse la fecha, los precios se actualizarán al día de la nueva fecha.");
    vineta(`El presupuesto tiene validez por ${datos.validez} días.`);
    vineta("Este presupuesto tiene un fin orientativo, quedando el presupuesto definitivo sujeto a las eventuales variaciones de los precios del mercado al momento del pago final.");
    vineta("El presupuesto definitivo se actualiza por IPC, y será presentado 10 días antes del evento.");
    y += 3;
    tituloSeccion("Condiciones de pago");
    vineta("Adelanto: 30% del presupuesto inicial, para reservar mobiliario y la fecha.");
    vineta("Saldo: 7 días hábiles antes del día de armado.");
    y += 3;
    tituloSeccion("Todos los elementos del presupuesto son a modo de ALQUILER");
    vineta("El presupuesto incluye la provisión de flores y floreros, muebles y objetos, montaje y gastos de envío.");
    vineta("La reserva de fecha y mobiliario se efectúa mediante el pago del 30% del presupuesto inicial.");
    vineta("Se deberá dejar, antes de la fecha de entrega prevista, un cheque de $2.000.000 en concepto de garantía.");
    vineta("Los muebles y objetos deben ser devueltos en las mismas condiciones; en caso de robo o rotura de los objetos alquilados, la reposición correrá por cuenta del cliente.");
    vineta("Si el evento se suspendiera, pospusiera o cancelara por cualquier motivo no imputable a HERMANAS CARADONTI, el anticipo no será reembolsable.");
    y += 4;

    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(70, 70, 70);
    const clausula =
      "\"A los efectos del presente presupuesto se declara que el mismo incluye el cumplimiento de la totalidad de las habilitaciones locales requeridas, así como la utilización de material debidamente tratado y autorizado conforme las regulaciones nacionales, provinciales y municipales específicas. Asimismo, contempla el total cumplimiento de las obligaciones laborales, previsionales y de riesgo del trabajo del personal a cargo de la empresa.\"";
    for (const linea of doc.splitTextToSize(clausula, CW) as string[]) {
      asegurarTexto(lh);
      doc.text(linea, M, y);
      y += lh;
    }
    y += 6;
    asegurarTexto(8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(40, 40, 40);
    doc.text("Habiendo sido notificado de las condiciones de pago, acepto las mismas.", M, y);

    // Firma al pie: si el texto llegó muy abajo, va en una página nueva.
    if (y > PH - 48) nuevaPagina(20);
    const yFirma = PH - 38;
    const gap = 10;
    const ancho = (CW - 2 * gap) / 3;
    doc.setDrawColor(120, 120, 120);
    doc.setLineWidth(0.3);
    ["Firma", "Aclaración", "DNI"].forEach((label, i) => {
      const cx = M + i * (ancho + gap);
      doc.line(cx, yFirma, cx + ancho, yFirma);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(90, 90, 90);
      doc.text(label, cx, yFirma + 5);
    });
  }

  pie();
  const nro = (datos.presupuestoNro || "sin-numero").replace(/[^\w-]+/g, "-");
  doc.save(`presupuesto-HC-${nro}-${datos.fecha}-${modo}.pdf`);
}
