import { createHash } from "node:crypto";
import { cpSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// What pdf.js reads besides a PDF (src/pdf/pdfjs.ts): character maps of fonts that don't carry theirs, the standard
// fonts, and the JavaScript decoders of JPEG 2000 and JBIG2 images. They are served by this site under /pdfjs/, so
// that showing a PDF never fetches anything from elsewhere; each folder keeps only these files (and their licences).
const PDFJS_FILES: Record<string, (name: string) => boolean> = {
  cmaps: (name) => name.endsWith(".bcmap") || name === "LICENSE",
  standard_fonts: () => true,
  wasm: (name) => name.endsWith("_nowasm_fallback.js") || name.startsWith("LICENSE"),
};
const TYPES: Record<string, string> = { ".js": "text/javascript", ".ttf": "font/ttf" };

function pdfjsData(): Plugin {
  const root = path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
  let outDir = "";
  return {
    name: "whispmind-pdfjs-data",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    // In development, from the package itself.
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const [, folder = "", name = "", ...more] = (req.url ?? "").split("?")[0]!.split("/");
        if (more.length || !Object.hasOwn(PDFJS_FILES, folder) || !/^[\w-][\w.-]*$/.test(name) || !PDFJS_FILES[folder]!(name)) return next();
        // Read at once rather than checked first: a missing file or a folder is simply not served from here.
        let data: Buffer;
        try {
          data = readFileSync(path.join(root, folder, name));
        } catch {
          return next();
        }
        res.setHeader("Content-Type", TYPES[path.extname(name)] ?? "application/octet-stream");
        res.end(data);
      });
    },
    // In the build, copied next to the app's files.
    writeBundle() {
      for (const [folder, keep] of Object.entries(PDFJS_FILES)) {
        const from = path.join(root, folder);
        cpSync(from, path.join(outDir, "pdfjs", folder), { recursive: true, filter: (src) => src === from || keep(path.basename(src)) });
      }
    },
  };
}

// Puts src/old-browser.js into the page, before the app's script and unchanged: what goes through the build is written for
// the browsers of its target, and this is for the others. Its name in the build carries a hash, as those of the other
// files there: a browser that has it doesn't ask for it again, so it holds up no start.
function oldBrowserNotice(): Plugin {
  const source = readFileSync(path.join(import.meta.dirname, "src/old-browser.js"), "utf8");
  const built = `assets/old-browser-${createHash("sha256").update(source).digest("hex").slice(0, 8)}.js`;
  let src = "/src/old-browser.js";
  return {
    name: "whispmind-old-browser",
    configResolved(config) {
      if (config.command === "build") src = config.base + built;
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: built, source });
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) => {
        const at = html.search(/<script type="module"[^>]* src="\/(src\/main\.tsx|assets\/)/);
        if (at < 0) throw new Error("index.html has no script of the app to put old-browser.js before");
        return `${html.slice(0, at)}<script defer src="${src}"></script>\n    ${html.slice(at)}`;
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsData(), oldBrowserNotice()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000", "/collab": { target: "ws://localhost:3000", ws: true } },
  },
});
