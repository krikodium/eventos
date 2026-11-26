import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import { puedeVerSeccion, seccionDeRuta } from "@/lib/permisos";

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const publicAuthPaths = ["/login", "/activar"];
  const isPublicAuthPage = publicAuthPaths.some(
    (path) => req.nextUrl.pathname === path || req.nextUrl.pathname.startsWith(`${path}/`)
  );

  if (!isLoggedIn && !isPublicAuthPage) {
    return Response.redirect(new URL("/login", req.nextUrl));
  }

  if (isLoggedIn && req.nextUrl.pathname.startsWith("/login")) {
    return Response.redirect(new URL("/", req.nextUrl));
  }

  if (isLoggedIn) {
    // Mismo criterio que la navbar (seccionesVisibles). Los permisos de la
    // sesión se recalculan contra la base en el callback jwt de auth.ts.
    const seccion = seccionDeRuta(req.nextUrl.pathname);
    const usuario = req.auth?.user;
    const permitido =
      seccion === null ||
      (seccion === "soloAdmin" ? usuario?.role === "ADMIN" : puedeVerSeccion(usuario, seccion));
    if (!permitido) {
      return Response.redirect(new URL("/", req.nextUrl));
    }
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
