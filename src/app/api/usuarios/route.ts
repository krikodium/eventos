import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crearAccesoTemporal, normalizarEmail } from "@/lib/acceso-temporal";
import { registrarAuditoria } from "@/lib/auditoria";
import { PERMISO_KEYS, permisosDe } from "@/lib/permisos";

/** Solo claves de permiso conocidas con valor booleano; el resto se descarta. */
function sanearPermisos(raw: unknown): Record<string, boolean> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, boolean> = {};
  for (const k of PERMISO_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    const body = await req.json();
    const { email: rawEmail, role, eventosPermisos } = body;
    const email = normalizarEmail(rawEmail);
    const name = String(body.name ?? "").trim();
    if (!email || !name) {
      return NextResponse.json(
        { error: "Faltan campos: email, name" },
        { status: 400 }
      );
    }
    if (name.length > 100 || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) {
      return NextResponse.json({ error: "Nombre o email no válidos" }, { status: 400 });
    }
    const existing = await prisma.eventosUsuario.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "El email ya está registrado" }, { status: 400 });
    }
    const isAdmin = role === "ADMIN";
    // Finanzas no viene con el rol: un admin nuevo arranca sin navReportes
    // y otro admin se lo da explícitamente desde Usuarios.
    const permisos = isAdmin ? { navReportes: false } : sanearPermisos(eventosPermisos);
    // Finanzas (montos globales) solo lo otorga quien ya lo tiene.
    if (permisos?.navReportes === true && !permisosDe(session.user)?.navReportes) {
      return NextResponse.json({ error: "Solo quien ve Finanzas y Reportes puede otorgar ese permiso" }, { status: 403 });
    }

    const acceso = await crearAccesoTemporal();
    const user = await prisma.$transaction(async (tx) => {
      const creado = await tx.eventosUsuario.create({
      data: {
        email,
        name,
        password: null,
        emailVerified: null,
        accesoTemporalHash: acceso.claveHash,
        accesoTemporalExpiraAt: acceso.expiraAt,
        accesoTemporalIntentos: 0,
        accesoTemporalBloqueadoHasta: null,
        role: isAdmin ? "ADMIN" : "EMPLEADO",
        ...(permisos ? { eventosPermisos: permisos } : {}),
      },
      });
      await registrarAuditoria(tx, {
        entidad: "USUARIO",
        entidadId: creado.id,
        eventoId: null,
        usuarioId: session.user.id,
        accion: "CREAR",
        detalle: { email: creado.email, role: creado.role, eventosPermisos: permisos },
      });
      return creado;
    });

    return NextResponse.json(
      {
        usuario: { id: user.id, email: user.email, name: user.name, role: user.role },
        accesoTemporal: { clave: acceso.clave, expiraAt: acceso.expiraAt.toISOString() },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Error al crear usuario" }, { status: 500 });
  }
}
