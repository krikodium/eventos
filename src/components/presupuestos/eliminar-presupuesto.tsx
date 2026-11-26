"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/confirm-dialog";

export function EliminarPresupuesto({ id, nombre }: { id: string; nombre: string }) {
  const router = useRouter();
  const [eliminando, setEliminando] = useState(false);
  const [error, setError] = useState("");
  const [confirmar, dialogo] = useConfirm();

  async function eliminar() {
    if (eliminando) return;
    const si = await confirmar({
      titulo: `¿Eliminar el presupuesto de “${nombre}”?`,
      detalle: "También se eliminan sus sectores y líneas. Queda registrado en la auditoría, pero no se puede deshacer.",
      confirmar: "Eliminar",
      peligro: true,
    });
    if (!si) return;

    setEliminando(true);
    setError("");
    try {
      const response = await fetch(`/api/presupuestos/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "No se pudo eliminar el presupuesto");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar el presupuesto");
      setEliminando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      {dialogo}
      <button
        type="button"
        onClick={eliminar}
        disabled={eliminando}
        aria-label={`Eliminar presupuesto de ${nombre}`}
        className="btn btn-sm text-rose-600 hover:bg-rose-50"
      >
        <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6" />
        </svg>
        {eliminando ? "Eliminando…" : "Eliminar"}
      </button>
      {error && <p role="alert" className="max-w-64 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
