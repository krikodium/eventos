import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const rubros = await prisma.rubro.findMany({ orderBy: { nombre: "asc" } });
  return NextResponse.json(rubros);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
    if (!nombre) return NextResponse.json({ error: "Falta el nombre" }, { status: 400 });
    if (nombre.length > 80) return NextResponse.json({ error: "Hasta 80 caracteres" }, { status: 400 });
    const rubro = await prisma.rubro.create({ data: { nombre } });
    return NextResponse.json(rubro);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "Ya existe un rubro con ese nombre" }, { status: 409 });
    }
    console.error(err);
    return NextResponse.json({ error: "Error al crear rubro" }, { status: 500 });
  }
}
