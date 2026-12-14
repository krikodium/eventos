/**
 * Ruta segura para redirigir dentro de la app (callbackUrl del login).
 * Se resuelve con el parser de URL, el mismo que después interpreta la ruta, y se
 * valida también la ruta YA normalizada: "/.//evil.com" es del mismo origen, pero
 * su pathname queda en "//evil.com", que al navegar sale del sitio.
 */
export function rutaInterna(pedida: string, origen: string): string {
  try {
    const url = new URL(pedida, origen);
    if (url.origin !== origen) return "/";
    const ruta = url.pathname + url.search + url.hash;
    return new URL(ruta, origen).origin === origen ? ruta : "/";
  } catch {
    return "/";
  }
}
