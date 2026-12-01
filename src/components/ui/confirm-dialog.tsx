"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/**
 * Confirmación propia en reemplazo de window.confirm. Usa <Dialog> por debajo.
 *
 * Uso:
 *   const [confirmar, dialogo] = useConfirm();
 *   if (!(await confirmar({ titulo: "¿Eliminar?", detalle: "…", peligro: true }))) return;
 *   …
 *   return <>{dialogo}…</>;
 *
 * El foco arranca en el primer botón (Cancelar): Enter sin mirar nunca confirma algo destructivo.
 * `cancelar: null` deja un solo botón (sirve como reemplazo de window.alert).
 */

type Opciones = {
  titulo: string;
  detalle?: string;
  confirmar?: string;
  cancelar?: string | null;
  peligro?: boolean;
};

export function useConfirm(): [(o: Opciones) => Promise<boolean>, React.ReactNode] {
  const [opciones, setOpciones] = useState<Opciones | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirmar = useCallback((o: Opciones) => {
    setOpciones(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const cerrar = useCallback((valor: boolean) => {
    resolver.current?.(valor);
    resolver.current = null;
    setOpciones(null);
  }, []);

  const dialogo = opciones ? (
    <Dialog
      open
      size="sm"
      showClose={false}
      className="confirm-dialog"
      onClose={() => cerrar(false)}
      title={opciones.titulo}
      description={opciones.detalle}
      footer={
        <>
          {opciones.cancelar !== null && (
            <Button variant="secondary" size="sm" onClick={() => cerrar(false)}>
              {opciones.cancelar ?? "Cancelar"}
            </Button>
          )}
          <Button variant={opciones.peligro ? "danger" : "primary"} size="sm" onClick={() => cerrar(true)}>
            {opciones.confirmar ?? "Confirmar"}
          </Button>
        </>
      }
    />
  ) : null;
  return [confirmar, dialogo];
}
