// Test puro: no toca la base. Variantes de open redirect en callbackUrl del login.
import assert from "node:assert/strict";
import { rutaInterna } from "../src/lib/ruta-interna";

const origen = "https://app.test";
const barra = String.fromCharCode(92);
const tab = String.fromCharCode(9);
const salto = String.fromCharCode(10);

for (const ataque of [
  "//evil.com", `/${barra}evil.com`, `/${tab}/evil.com`, `/${salto}/evil.com`,
  "/.//evil.com", "/..//evil.com", "/x/..//evil.com", "/%2e//evil.com", `/.${barra}${barra}evil.com`,
  "https://app.test//evil.com", "https://evil.com", "javascript:alert(1)", "data:text/html,x",
]) {
  const ruta = rutaInterna(ataque, origen);
  assert.equal(new URL(ruta, origen).origin, origen, `${JSON.stringify(ataque)} salió a ${ruta}`);
  assert.ok(!ruta.startsWith("//"), `${JSON.stringify(ataque)} devolvió ${ruta}`);
}
assert.equal(rutaInterna("/", origen), "/");
assert.equal(rutaInterna("/eventos/abc?s=pagos#x", origen), "/eventos/abc?s=pagos#x");

console.log("callbackUrl: rutas internas y variantes de open redirect OK");
