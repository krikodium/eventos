import NextAuth from "next-auth";
import { cache } from "react";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { PERMISO_KEYS, resolvePermisos, type EventosPermisos } from "./permisos";

/** Lee JSON de permisos sin usar el campo en `select` del client (evita mismatch schema/client y funciona en login Node). */
async function fetchEventosPermisosRaw(userId: string): Promise<Prisma.JsonValue | null> {
  try {
    const rows = await prisma.$queryRaw<{ eventosPermisos: Prisma.JsonValue | null }[]>(
      Prisma.sql`SELECT "eventosPermisos" FROM "EventosUsuario" WHERE "id" = ${userId} LIMIT 1`
    );
    return rows[0]?.eventosPermisos ?? null;
  } catch {
    return null;
  }
}

type EstadoSesion = {
  tienePassword: boolean;
  activo: boolean;
  authVersion: number;
  role: string;
  eventosPermisos: Prisma.JsonValue | null;
};

/**
 * Estado vigente del usuario para validar y refrescar la sesión en cada
 * request. Nunca trae el hash de la contraseña, solo si existe.
 */
const fetchEstadoSesion = cache(async function fetchEstadoSesion(userId: string): Promise<EstadoSesion | null> {
  const rows = await prisma.$queryRaw<EstadoSesion[]>(Prisma.sql`
    SELECT ("password" IS NOT NULL) AS "tienePassword",
           "activo",
           "authVersion",
           "role"::text AS "role",
           "eventosPermisos"
    FROM "EventosUsuario"
    WHERE "id" = ${userId}
    LIMIT 1
  `);
  return rows[0] ?? null;
});

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = String(credentials.email).trim().toLowerCase();
        const password = String(credentials.password);
        if (!email || !password) return null;

        const user = await prisma.eventosUsuario.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            password: true,
            role: true,
            authVersion: true,
            activo: true,
          },
        });

        // Un usuario desactivado no entra aunque la contraseña sea correcta.
        if (!user?.password || !user.activo) return null;

        const isValid = await compare(password, user.password);
        if (!isValid) return null;

        const role = String(user.role);
        const stored = await fetchEventosPermisosRaw(user.id);
        const permisos = resolvePermisos(role, stored);

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? user.email,
          role,
          permisos,
          authVersion: user.authVersion,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.email = user.email;
        token.name = user.name;
        const u = user as { permisos?: EventosPermisos; authVersion?: number };
        token.authVersion = u.authVersion;
        if (u.permisos) {
          token.permisos = u.permisos;
        }
      } else if (token.id) {
        // En cada request: la sesión muere si el usuario se desactivó, perdió
        // la contraseña o cambió su authVersion (reset de acceso, cambio de
        // rol). Rol y permisos se recalculan desde la base, así que un cambio
        // de permisos aplica sin volver a iniciar sesión.
        let current: EstadoSesion | null;
        try {
          current = await fetchEstadoSesion(String(token.id));
        } catch (err) {
          // Base caída o en frío: no se desloguea a nadie por un error
          // transitorio, pero tampoco se confía en el rol/permisos del token
          // (podrían estar revocados). La sesión queda "sin verificar": sin
          // permisos y la API responde 503 hasta el próximo request que lea la base.
          console.error("auth: no se pudo validar la sesión contra la base", err);
          return { ...token, sinVerificar: true };
        }
        if (
          !current?.tienePassword ||
          !current.activo ||
          current.authVersion !== token.authVersion
        ) {
          return null;
        }
        token.role = current.role;
        token.permisos = resolvePermisos(current.role, current.eventosPermisos);
        delete token.sinVerificar;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string;
        session.user.email = (token.email as string) ?? "";
        session.user.name = (token.name as string) ?? token.email ?? "";
        session.user.role = String(token.role ?? "EMPLEADO");
        const fromToken = token.permisos as EventosPermisos | undefined;
        session.user.permisos = fromToken ?? resolvePermisos(session.user.role, null);
        if (token.sinVerificar) {
          // Falla cerrada: sin poder verificar contra la base, ningún privilegio.
          session.user.sinVerificar = true;
          session.user.role = "EMPLEADO";
          session.user.permisos = Object.fromEntries(
            PERMISO_KEYS.map((k) => [k, false])
          ) as EventosPermisos;
        }
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 días
  },
});
