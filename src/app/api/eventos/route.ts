import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validarEvento } from "@/lib/eventos-validacion";

/** Listado liviano: sin montos. La información monetaria vive en Finanzas. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const eventos = await prisma.evento.findMany({
    orderBy: { fecha: "desc" },
    select: { id: true, nombre: true, cliente: true, fecha: true, estado: true, tipo: true },
  });
  return NextResponse.json(eventos);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const v = validarEvento(body, { parcial: false });
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const { nombre, fecha, tipo, cliente, ...resto } = v.datos;
    const evento = await prisma.evento.create({
      data: { nombre: nombre!, fecha: fecha!, tipo: tipo!, cliente: cliente!, ...resto },
    });
    return NextResponse.json(evento);
  } catch (err) {
    console.error("POST evento:", err);
    return NextResponse.json({ error: "No se pudo crear el evento" }, { status: 500 });
  }
}
