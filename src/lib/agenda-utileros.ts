import { fechaArgentina } from "./fechas";

type ColumnaTarea = { tipo: string; label: string; offsetDias?: number };


/** Fechas relativas de la planilla. Las tareas adicionales quedan sin día asignado. */
export function columnasTareas(diasArmado: number, presentes: ReadonlySet<string>): ColumnaTarea[] {
  const cantidad = presentes.has("ARMADO_3") ? 3 : Math.min(3, Math.max(diasArmado, presentes.has("ARMADO_2") ? 2 : 1));
  const armado = Array.from({ length: cantidad }, (_, indice) => ({
    tipo: `ARMADO_${indice + 1}`,
    label: cantidad === 1 ? "Armado" : `Armado ${indice + 1}`,
    offsetDias: indice - cantidad,
  }));
  return [
    ...armado,
    { tipo: "GUARDIA", label: "Guardia", offsetDias: 0 },
    { tipo: "EVENTO", label: "Día evento", offsetDias: 0 },
    { tipo: "DESARME_EVENTO", label: "Des. evento", offsetDias: 1 },
    { tipo: "DESARME_DEPO", label: "Des. depósito", offsetDias: 2 },
    { tipo: "VIATICOS", label: "Viáticos" },
    { tipo: "EXTRA", label: "Extra" },
  ];
}

export function desplazarFecha(fecha: Date, dias: number): Date {
  const resultado = new Date(fecha);
  resultado.setUTCDate(resultado.getUTCDate() + dias);
  return resultado;
}

/** Normaliza el día del evento antes de calcular la jornada, incluso con registros anteriores al mediodía UTC. */
export function fechaJornadaUtilero(fechaEvento: Date, offsetDias: number): Date {
  return desplazarFecha(new Date(`${fechaArgentina(fechaEvento)}T12:00:00Z`), offsetDias);
}
