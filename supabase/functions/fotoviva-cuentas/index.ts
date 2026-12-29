// Cuentas de Foto Viva. Solo quien tiene rol "admin" puede ver y cambiar las cuentas.
// La llave de servicio vive solo aquí, en Supabase; nunca en el navegador.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.47.10";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const correoValido = (c: unknown) => typeof c === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.trim());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ error: "Método no permitido" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quien, error: eQuien } = await sb.auth.getUser(token);
  if (eQuien || !quien?.user) return resp({ error: "Tienes que entrar con tu cuenta." }, 401);
  const yo = quien.user;

  const { data: miPerfil } = await sb.from("perfiles").select("rol").eq("id", yo.id).maybeSingle();
  const miRol = miPerfil?.rol ?? "usuario";

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }
  const accion = String(body.accion ?? "");

  if (accion === "yo") return resp({ id: yo.id, email: yo.email, rol: miRol });

  if (miRol !== "admin") return resp({ error: "Solo un administrador puede cambiar las cuentas." }, 403);

  if (accion === "listar") {
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) return resp({ error: error.message }, 500);
    const { data: perfiles } = await sb.from("perfiles").select("id,rol");
    const roles = new Map((perfiles ?? []).map((p) => [p.id, p.rol]));
    const cuentas = data.users
      .map((u) => ({ id: u.id, email: u.email, rol: roles.get(u.id) ?? "usuario", creado: u.created_at, ultimo: u.last_sign_in_at, confirmado: !!u.email_confirmed_at }))
      .sort((a, b) => String(a.email).localeCompare(String(b.email)));
    return resp({ cuentas });
  }

  if (accion === "crear") {
    if (!correoValido(body.email)) return resp({ error: "Escribe un correo válido." }, 400);
    const clave = String(body.clave ?? "");
    if (clave.length < 6) return resp({ error: "La contraseña necesita al menos 6 letras o números." }, 400);
    // Queda confirmada de una vez: no depende de que llegue un correo. Su rol inicial es "usuario".
    const { error } = await sb.auth.admin.createUser({ email: String(body.email).trim().toLowerCase(), password: clave, email_confirm: true });
    if (error) return resp({ error: /already|registered|exists/i.test(error.message) ? "Ese correo ya tiene cuenta." : error.message }, 400);
    return resp({ ok: true });
  }

  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return resp({ error: "Cuenta no válida." }, 400);

  if (accion === "rol") {
    const rol = String(body.rol ?? "");
    if (rol !== "admin" && rol !== "usuario") return resp({ error: "Rol no válido." }, 400);
    if (rol === "usuario") {
      const { count } = await sb.from("perfiles").select("id", { count: "exact", head: true }).eq("rol", "admin").neq("id", id);
      if (!count) return resp({ error: "Tiene que quedar al menos un administrador." }, 400);
    }
    const { error } = await sb.from("perfiles").upsert({ id, rol });
    if (error) return resp({ error: error.message }, 500);
    return resp({ ok: true });
  }

  if (accion === "clave") {
    const clave = String(body.clave ?? "");
    if (clave.length < 6) return resp({ error: "La contraseña necesita al menos 6 letras o números." }, 400);
    const { error } = await sb.auth.admin.updateUserById(id, { password: clave });
    if (error) return resp({ error: error.message }, 400);
    return resp({ ok: true });
  }

  return resp({ error: "Acción no válida." }, 400);
});
