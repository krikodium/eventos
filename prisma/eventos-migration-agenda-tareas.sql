CREATE TABLE IF NOT EXISTS "AgendaTarea" (
  "id" TEXT NOT NULL,
  "claveCreacion" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "titulo" TEXT NOT NULL,
  "fecha" TIMESTAMP(3) NOT NULL,
  "eventoId" TEXT,
  "creadoPorId" TEXT NOT NULL,
  "completadaAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgendaTarea_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AgendaTarea_tipo_check" CHECK ("tipo" IN ('TAREA', 'PREPARAR_PAGO', 'PAGO_PROGRAMADO')),
  CONSTRAINT "AgendaTarea_eventoId_fkey" FOREIGN KEY ("eventoId") REFERENCES "Evento"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AgendaTarea_claveCreacion_key" ON "AgendaTarea"("claveCreacion");
CREATE INDEX IF NOT EXISTS "AgendaTarea_fecha_idx" ON "AgendaTarea"("fecha");
CREATE INDEX IF NOT EXISTS "AgendaTarea_creadoPorId_fecha_idx" ON "AgendaTarea"("creadoPorId", "fecha");
CREATE INDEX IF NOT EXISTS "AgendaTarea_eventoId_idx" ON "AgendaTarea"("eventoId");
