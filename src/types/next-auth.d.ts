import "next-auth";
import type { EventosPermisos } from "@/lib/permisos";

declare module "next-auth" {
  interface User {
    id?: string;
    role?: string;
    permisos?: EventosPermisos;
    authVersion?: number;
  }

  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: string;
      permisos: EventosPermisos;
      /** true = no se pudo validar contra la base: sin permisos (falla cerrada). */
      sinVerificar?: boolean;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    permisos?: EventosPermisos;
    authVersion?: number;
    sinVerificar?: boolean;
  }
}
