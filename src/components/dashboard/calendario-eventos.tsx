import Link from "next/link";

export function CalendarioEventos({ mes, hoy, eventos }: { mes: string; hoy: string; eventos: { id: string; nombre: string; fecha: string; estado: string }[] }) {
  const [anio, numeroMes] = mes.split("-").map(Number);
  const inicio = new Date(Date.UTC(anio, numeroMes - 1, 1, 12));
  const dias = new Date(Date.UTC(anio, numeroMes, 0)).getUTCDate();
  const espacios = (inicio.getUTCDay() + 6) % 7;
  const mover = (delta: number) => new Date(Date.UTC(anio, numeroMes - 1 + delta, 1, 12)).toISOString().slice(0, 7);
  return <section className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Calendario mensual de eventos">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-base font-semibold capitalize text-neutral-950">{inicio.toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" })}</h2><p className="mt-1 text-xs text-neutral-500">Agenda del mes · {eventos.length} evento{eventos.length === 1 ? "" : "s"}</p></div>
      <nav className="flex items-center gap-2" aria-label="Elegir mes">
        <Link aria-label="Mes anterior" href={`/?mes=${mover(-1)}`} className="rounded-lg border border-neutral-200 px-3 py-1.5 hover:bg-neutral-50">←</Link>
        <Link href={`/?mes=${hoy.slice(0, 7)}`} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium hover:bg-neutral-50">Hoy</Link>
        <Link aria-label="Mes siguiente" href={`/?mes=${mover(1)}`} className="rounded-lg border border-neutral-200 px-3 py-1.5 hover:bg-neutral-50">→</Link>
      </nav>
    </div>
    <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-neutral-100 bg-neutral-100">
      {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(d => <div key={d} className="bg-neutral-50 py-2 text-center text-[10px] font-semibold text-neutral-500 sm:text-xs">{d}</div>)}
      {Array.from({ length: Math.ceil((espacios + dias) / 7) * 7 }, (_, i) => {
        const dia = i - espacios + 1;
        if (dia < 1 || dia > dias) return <div key={i} className="min-h-16 bg-neutral-50/80" />;
        const fecha = `${mes}-${String(dia).padStart(2, "0")}`;
        const delDia = eventos.filter(e => e.fecha === fecha);
        return <div key={i} className={`min-h-16 min-w-0 bg-white p-1 sm:p-2 ${fecha === hoy ? "ring-1 ring-inset ring-accent-500" : ""}`}>
          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${fecha === hoy ? "bg-accent-600 font-bold text-white" : "text-neutral-500"}`}>{dia}</span>
          <div className="mt-1 space-y-1">{delDia.map(e => <Link key={e.id} href={`/eventos/${e.id}`} title={e.nombre} className={`block line-clamp-2 break-words rounded px-1 py-1.5 text-[10px] font-medium leading-tight sm:px-2 sm:text-xs ${e.estado === "CANCELADO" ? "bg-neutral-100 text-neutral-500 line-through" : "bg-accent-50 text-accent-800 hover:bg-accent-100"}`}>{e.nombre}</Link>)}</div>
        </div>;
      })}
    </div>
    <div className="mt-3 space-y-2 sm:hidden">{eventos.map(e => <Link key={e.id} href={`/eventos/${e.id}`} className="flex items-start gap-2 text-xs text-neutral-700"><span className="rounded bg-accent-50 px-2 py-1 font-bold text-accent-700">{e.fecha.slice(8)}</span><span className="py-1">{e.nombre}</span></Link>)}</div>
    {eventos.length === 0 ? <p className="mt-4 text-xs text-neutral-500">Sin eventos en este mes. Podés navegar a otros meses.</p> : <div className="mt-4 flex flex-wrap gap-3 text-xs text-neutral-500"><span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-accent-500" />Eventos · tocá un nombre para abrirlo</span></div>}
  </section>;
}
