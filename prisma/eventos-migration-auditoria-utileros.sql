-- El historial se conserva aunque se elimine la entidad registrada.
CREATE TABLE IF NOT EXISTS "RegistroAuditoria" (
  "id" TEXT NOT NULL,
  "entidad" TEXT NOT NULL,
  "entidadId" TEXT NOT NULL,
  "eventoId" TEXT,
  "usuarioId" TEXT NOT NULL,
  "accion" TEXT NOT NULL,
  "detalle" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RegistroAuditoria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RegistroAuditoria_entidad_entidadId_idx"
  ON "RegistroAuditoria"("entidad", "entidadId");
CREATE INDEX IF NOT EXISTS "RegistroAuditoria_eventoId_idx"
  ON "RegistroAuditoria"("eventoId");
