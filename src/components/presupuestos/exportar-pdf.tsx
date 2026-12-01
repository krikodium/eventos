"use client";

import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { generarPdfPresupuesto, type DatosPdf, type SectorPdf } from "@/lib/presupuestos/pdf";

/** Datos de cabecera que necesita el PDF (los importes llegan aparte). */
export type CabeceraPdf = Omit<DatosPdf, "sectores" | "totales">;

/**
 * Botones de PDF cliente / interno. El PDF se arma en el navegador con jsPDF
 * a partir de lo que muestra el editor y de los totales del servidor.
 */
export function ExportarPdf({
  cabecera,
  sectores,
  totales,
}: {
  cabecera: CabeceraPdf;
  sectores: SectorPdf[];
  totales: DatosPdf["totales"];
}) {
  const [generando, setGenerando] = useState<"cliente" | "interno" | null>(null);
  const [error, setError] = useState("");
  const vacio = !sectores.some((s) => s.lineas.some((l) => !l.deshabilitado));

  async function generar(modo: "cliente" | "interno") {
    setGenerando(modo);
    setError("");
    try {
      await generarPdfPresupuesto({ ...cabecera, sectores, totales }, modo);
    } catch (err) {
      console.error("PDF presupuesto:", err);
      setError("No se pudo generar el PDF. Probá de nuevo.");
    } finally {
      setGenerando(null);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => generar("cliente")}
          disabled={generando !== null || vacio}
          title={vacio ? "Cargá al menos un ítem activo" : "PDF con precios al cliente, para enviar"}
        >
          {generando === "cliente" && <LoadingSpinner className="h-4 w-4" />}
          PDF cliente
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => generar("interno")}
          disabled={generando !== null || vacio}
          title={vacio ? "Cargá al menos un ítem activo" : "PDF con costos, margen y reparto por canal"}
        >
          {generando === "interno" && <LoadingSpinner className="h-4 w-4" />}
          PDF interno
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
