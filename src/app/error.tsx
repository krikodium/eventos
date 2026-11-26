"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Server/render error:", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div role="alert" className="surface w-full max-w-md px-6 py-8 text-center">
        <p className="section-eyebrow">Error</p>
        <h1 className="mb-2 text-2xl font-semibold tracking-[-0.025em] text-neutral-950">Algo salió mal</h1>
        <p className="mb-6 text-sm leading-relaxed text-neutral-600">
          No pudimos cargar esta pantalla. Probá de nuevo; si sigue fallando, avisale al administrador
          {error.digest ? (
            <>
              {" "}con este código:{" "}
              <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-700">{error.digest}</code>
            </>
          ) : null}
          .
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => reset()}>Reintentar</Button>
          <Button href="/" variant="secondary">Ir al inicio</Button>
        </div>
      </div>
    </div>
  );
}
