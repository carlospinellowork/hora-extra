// Gera os arquivos da marca a partir de public/logo.js:
//   public/logo.svg  (ícone da aba)
//   docs/logo.svg    (README)
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { logoSvg } from "../public/logo.js";

const root = path.resolve(import.meta.dirname, "..");
mkdirSync(path.join(root, "docs"), { recursive: true });
writeFileSync(path.join(root, "public", "logo.svg"), logoSvg(2));
writeFileSync(path.join(root, "docs", "logo.svg"), logoSvg(8));
console.log("Marca gerada: public/logo.svg e docs/logo.svg");
