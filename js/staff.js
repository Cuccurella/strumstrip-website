// Accesso staff condiviso da Admin, Studio Folio e Creative Studio.
// Il ruolo è verificato con la RPC strumstrip_is_admin(); le RLS sul database applicano comunque le regole.
import { auth } from "./sb.js";
import { $ } from "./site.js";

export async function requireStaff({ onReady, gate = "#gate", shell = "#shell", form = "#gate-form", email = "#g-email", pass = "#g-pass", err = "#g-err", allowOffline = false } = {}) {
  const show = async () => {
    const ok = auth.user && (await auth.isAdmin());
    $(gate).hidden = !!ok; $(shell).hidden = !ok;
    if (ok) onReady?.(auth.user);
  };
  $(form).onsubmit = async (e) => {
    e.preventDefault(); $(err).textContent = "";
    const b = $(form).querySelector("button"); b.disabled = true;
    try {
      await auth.signIn($(email).value, $(pass).value);
      $(pass).value = "";
      if (!(await auth.isAdmin())) { await auth.signOut(); $(err).textContent = "Questo account non ha i permessi dello staff."; return; }
      await show();
    } catch (ex) { $(err).textContent = ex.message; }
    finally { b.disabled = false; }
  };
  auth.onChange((s) => { if (!s) { $(gate).hidden = false; $(shell).hidden = true; } });
  if (allowOffline && !auth.user) { $(gate).hidden = false; $(shell).hidden = true; return; }
  await show();
}
