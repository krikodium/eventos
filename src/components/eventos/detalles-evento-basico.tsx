"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { fechaArgentina } from "@/lib/fechas";
import { TIPO_EVENTO } from "@/lib/estados";

type Evento = {
  nombre: string;
  fecha: Date;
  fechaFin?: Date | null;
  tipo: string;
  cliente: string;
  descripcion: string | null;
  organizadora: string | null;
  provincia: string | null;
  localidad: string | null;
  lugar?: string | null;
  direccion?: string | null;
  seguroBeneficiarios?: string | null;
  seguroContacto?: string | null;
  seguroRequisitos?: string | null;
};

const formatoFecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "full", timeZone: "UTC" });

function fechasEvento(evento: Evento) {
  const inicio = formatoFecha.format(new Date(fechaArgentina(evento.fecha)));
  const fin = evento.fechaFin ? formatoFecha.format(new Date(fechaArgentina(evento.fechaFin))) : inicio;
  return fin === inicio ? inicio : `${inicio} al ${fin}`;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor?: string | null }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-[12px] font-medium text-neutral-500">{etiqueta}</dt>
      <dd className="whitespace-pre-line [overflow-wrap:anywhere] text-[14px] text-neutral-900">
        {valor || <span className="text-neutral-500">Sin cargar</span>}
      </dd>
    </div>
  );
}

export function DetallesEventoBasico({ evento }: { evento: Evento }) {
  const ubicacion = [evento.localidad, evento.provincia].filter(Boolean).join(", ");
  return (
    <section className="min-w-0" aria-labelledby="datos-evento-titulo">
      <header className="mb-3">
        <h2 id="datos-evento-titulo" className="text-lg font-semibold text-neutral-950">Datos del evento</h2>
      </header>
      <dl className="surface grid gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-5">
        <Dato etiqueta="Fecha" valor={fechasEvento(evento)} />
        <Dato etiqueta="Tipo" valor={TIPO_EVENTO[evento.tipo] ?? evento.tipo} />
        <Dato etiqueta="Cliente" valor={evento.cliente} />
        <Dato etiqueta="Organizadora" valor={evento.organizadora} />
        <Dato etiqueta="Lugar o predio" valor={evento.lugar} />
        <Dato etiqueta="Localidad y provincia" valor={ubicacion} />
        {evento.direccion && <Dato etiqueta="Dirección" valor={evento.direccion} />}
        {evento.descripcion && <Dato etiqueta="Descripción" valor={evento.descripcion} />}
      </dl>
    </section>
  );
}

export function DatosSeguroEvento({ evento }: { evento: Evento }) {
  const [estadoCopia, setEstadoCopia] = useState<"copiado" | "error" | null>(null);
  const hayDatos = Boolean(evento.seguroBeneficiarios || evento.seguroRequisitos || evento.seguroContacto);
  const ubicacion = [evento.direccion, evento.localidad, evento.provincia].filter(Boolean).join(", ");
  const texto = [
    `Evento: ${evento.nombre}`,
    `Fecha: ${fechasEvento(evento)}`,
    evento.lugar && `Lugar: ${evento.lugar}`,
    ubicacion && `Dirección: ${ubicacion}`,
    evento.seguroBeneficiarios && `Cláusula de no repetición a favor de:\n${evento.seguroBeneficiarios}`,
    evento.seguroRequisitos && `Documentación requerida:\n${evento.seguroRequisitos}`,
    evento.seguroContacto && `Correo para enviar documentación: ${evento.seguroContacto}`,
  ].filter(Boolean).join("\n\n");

  async function copiarDatos() {
    try {
      await navigator.clipboard.writeText(texto);
      setEstadoCopia("copiado");
    } catch {
      setEstadoCopia("error");
    }
  }

  return (
    <section className="min-w-0" aria-labelledby="datos-seguro-titulo">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-3">
        <h2 id="datos-seguro-titulo" className="text-[15px] font-semibold text-neutral-950">Seguro de no repetición</h2>
        {hayDatos && (
          <Button variant="secondary" onClick={copiarDatos}>
            {estadoCopia === "copiado" ? "Datos copiados" : "Copiar datos"}
          </Button>
        )}
      </header>
      <div className="surface">
        {hayDatos ? (
          <dl className="grid gap-4 px-5 py-4">
            <Dato etiqueta="Beneficiarios y CUIT" valor={evento.seguroBeneficiarios} />
            <Dato etiqueta="Documentación requerida" valor={evento.seguroRequisitos} />
            <Dato etiqueta="Correo de envío" valor={evento.seguroContacto} />
          </dl>
        ) : (
          <EmptyState compact title="Todavía no hay datos del seguro" />
        )}
        <div role="status" className={estadoCopia === "error" ? "px-5 pb-4 text-sm text-neutral-700" : "sr-only"}>
          {estadoCopia === "copiado" && "Datos del seguro copiados al portapapeles."}
          {estadoCopia === "error" && "El navegador no pudo copiar los datos. Seleccionalos para copiarlos manualmente."}
        </div>
        {estadoCopia === "error" && (
          <div className="px-5 pb-4">
            <textarea aria-label="Ficha de seguro para copiar" rows={6} readOnly value={texto} className="w-full text-sm" />
          </div>
        )}
      </div>
    </section>
  );
}
