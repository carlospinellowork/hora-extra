// Identifica a versão do código em disco: versão do package.json + o arquivo mais recente.
// O servidor guarda a dele ao subir; o hook e o `hx` comparam com a do disco e, se o código
// mudou (git pull, atualização), reiniciam o servidor. Sem dependências: também é copiado
// para ~/.hora-extra e usado pelo hook.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export function buildId(root) {
  let version = "0";
  try { version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version || version; } catch {}
  let latest = 0;
  for (const dir of ["bin", "src", "public"]) {
    let files = [];
    try { files = readdirSync(path.join(root, dir)); } catch {}
    for (const f of files) {
      try {
        const st = statSync(path.join(root, dir, f));
        if (st.isFile()) latest = Math.max(latest, st.mtimeMs);
      } catch {}
    }
  }
  return `${version}-${Math.floor(latest).toString(36)}`;
}
