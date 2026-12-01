"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useConfirm } from "@/components/ui/confirm-dialog";

/** Botón "Convertir" de un presupuesto del generador viejo. */
export function ConvertirLegado({ presupuestoId }: { presupuestoId: string }) {
  const router = useRouter();
  const [confirmar, dialogo] = useConfirm();
  const [convirtiendo, setConvirtiendo] = useState(false);
  const [error, setError] = useState("");

  async function convertir() {
    const si = await confirmar({
      titulo: "¿Convertir a sectores y líneas?",
      detalle:
        "Se crea un sector “Ítems” con cada ítem (en ARS) y, si había honorarios o cargas, un sector “Honorarios y cargas”. Los datos originales no se borran.",
      confirmar: "Convertir",
    });
    if (!si) return;
    setConvirtiendo(true);
    setError("");
    try {
      const res = await fetch(`/api/presupuestos/${presupuestoId}/convertir`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data?.error === "string" ? data.error : "No se pudo convertir");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo convertir");
      setConvirtiendo(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      {dialogo}
      <button type="button" className="btn btn-primary" onClick={convertir} disabled={convirtiendo}>
        {convirtiendo && <LoadingSpinner className="h-4 w-4 text-white" />}
        Convertir
      </button>
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  );
}
