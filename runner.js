(async () => {
  //#region 1: ExternalDependencies
  {
    const s = Object.assign(document.createElement("script"), { src: "./coi-sw.min.js" });
    window.coi = document.coi = {
      quiet: !1,
      ...window.coi,
      ...document.coi,
      ready: new Promise(r => {
        s.onload = () => r(window.coi.ready),
        s.onerror = () => r(!1)
      })
    }, document.head.appendChild(s)
  };

  const { fflate, esbuild, Comlink } = await (async () => {
    await new Promise((resolve, reject) => {
      if (document.querySelector('script[src*="@tailwindcss/browser"]')) return resolve();
      const s = document.createElement("script");
      s.src = "https://unpkg.com/@tailwindcss/browser@4";
      s.onload = resolve;
      s.onerror = () => reject(new Error("Failed to load Tailwind v4 from unpkg"));
      document.head.appendChild(s);
    });

    const [fflateMod, rawEsbuildMod, comlinkMod] = await Promise.all([
      import("https://esm.sh/fflate@0.8.3"),
      import("https://esm.sh/esbuild-wasm@0.28.2/esm/browser.min.js"),
      import("https://cdn.jsdelivr.net/npm/comlink@4.4.2/+esm")
    ]);

    const esbuild = rawEsbuildMod.initialize ? rawEsbuildMod : rawEsbuildMod.default;
    return { fflate: fflateMod, esbuild, Comlink: comlinkMod };
  })();
  //#endregion

  //#region 2: DOMAndStylesManager
  const DOM = (() => {
    const SANDBOX_ATTR = "allow-scripts allow-modals allow-forms allow-popups allow-same-origin allow-pointer-lock";
    
    const twStyle = document.createElement("style");
    twStyle.setAttribute("type", "text/tailwindcss");
    twStyle.textContent = `@import "tailwindcss";`;
    document.head.appendChild(twStyle);

    document.body.className = "bg-zinc-950 text-zinc-100 min-h-screen font-sans antialiased overflow-x-hidden";

    const btnBase = "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer whitespace-nowrap";
    const btnSec = `${btnBase} border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 hover:text-white`;
    const btnPri = `${btnBase} border-blue-500 bg-blue-600 text-white hover:bg-blue-500 shadow-sm`;
    const btnDanger = `${btnBase} border-red-500 bg-red-600 text-white hover:bg-red-500 shadow-sm`;

    const html = `
      <div id="mainDashboard" class="max-w-3xl mx-auto my-12 p-6 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl flex flex-col gap-5">
        <div class="flex items-center justify-between border-b border-zinc-800 pb-4">
          <h3 class="text-lg font-bold text-zinc-100 tracking-tight">TypeScript & Python Runner</h3>
          <span class="text-xs bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded">Tailwind v4 JIT</span>
        </div>

        <div class="p-5 border border-zinc-700/80 rounded-lg bg-zinc-800/50 flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <label for="builtinSelect" class="text-sm font-medium text-zinc-200">
              📦 Select Built-in or Loaded Project (HTML, JS, TS, Python):
            </label>
            <button id="refreshBuiltinBtn" class="${btnSec}" title="Rescan built-in folders & URLs">↻ Refresh</button>
          </div>
          <div class="flex gap-2">
            <select id="builtinSelect" class="flex-1 bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs rounded-md px-3 py-2 outline-none focus:border-blue-500 cursor-pointer disabled:opacity-40">
              <option value="">Scanning built-in projects...</option>
            </select>
            <button id="loadBuiltinBtn" class="${btnPri}" disabled>▶ Run Selected</button>
          </div>
        </div>

        <div class="p-5 border-2 border-dashed border-zinc-700 hover:border-indigo-500 rounded-lg bg-zinc-800/40 transition">
          <label class="text-sm font-medium text-zinc-300 block cursor-pointer">
            Upload Files (.ts, .tsx, .js, .py, .css, .html, assets, .zip):
            <input id="fileInput" type="file" multiple class="mt-2 block w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-zinc-700 file:bg-zinc-800 file:text-zinc-200 file:text-xs file:cursor-pointer hover:file:bg-zinc-700" />
          </label>
        </div>
        <div class="p-5 border-2 border-dashed border-zinc-700 hover:border-indigo-500 rounded-lg bg-zinc-800/40 transition">
          <label class="text-sm font-medium text-zinc-300 block cursor-pointer">
            Or Upload Entire Project Directory:
            <input id="folderInput" type="file" webkitdirectory directory multiple class="mt-2 block w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-zinc-700 file:bg-zinc-800 file:text-zinc-200 file:text-xs file:cursor-pointer hover:file:bg-zinc-700" />
          </label>
        </div>
        <div class="pt-2 flex justify-end">
          <button id="viewActiveBtn" class="${btnSec} hidden">⤢ Reopen Full Viewport</button>
        </div>
      </div>

      <div id="runnerViewport" class="hidden fixed inset-0 w-screen h-screen z-50 bg-black flex-col">
        <header id="topbar" class="relative h-11 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between px-3 gap-2 shrink-0 select-none z-50">
          <div class="flex items-center gap-2">
            <button id="backBtn" class="${btnSec}" title="Back to uploads & project selector">📁 Projects</button>
            <span class="text-xs font-semibold text-zinc-400">Script:</span>
            <select id="entrySelect" disabled class="max-w-xs bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs rounded-md px-2.5 py-1 outline-none focus:border-blue-500 cursor-pointer disabled:opacity-40">
              <option>Loading projects...</option>
            </select>
            <button id="runBtn" class="${btnPri}" disabled>▶ Run</button>
            <button id="stopBtn" class="${btnDanger}" disabled>⏹ Stop</button>
          </div>
          <div class="flex items-center gap-2">
            <button id="downloadBtn" class="${btnSec}" disabled>💾 Export HTML</button>
            <button id="toggleLogsBtn" class="${btnSec}">📋 Console</button>
            <button id="fullscreenBtn" class="${btnSec}">⛶ Fullscreen</button>
          </div>
        </header>

        <main id="runnerArea" class="flex-1 w-full h-[calc(100vh-44px)] relative bg-black overflow-hidden">
          <iframe id="sandbox" class="w-full h-full border-0 block bg-white" sandbox="${SANDBOX_ATTR}"></iframe>
          <div id="canvasContainer" class="w-full h-full hidden bg-black"></div>
        </main>

        <div id="logsDrawer" class="absolute bottom-0 inset-x-0 h-64 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 flex flex-col transition-transform duration-200 translate-y-full z-40">
          <div class="h-8 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-300">
            <span class="font-semibold text-zinc-400">Console / Runtime Logs</span>
            <div class="flex gap-1.5">
              <button id="clearBtn" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700">Clear</button>
              <button id="closeLogsBtn" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700">✕ Close</button>
            </div>
          </div>
          <pre id="logs" class="flex-1 p-3 font-mono text-xs text-zinc-300 overflow-auto whitespace-pre-wrap break-all leading-relaxed">Waiting for selection or files...</pre>
        </div>
      </div>
    `;

    const wrapper = document.createElement("div");
    wrapper.innerHTML = html;
    while (wrapper.firstChild) document.body.appendChild(wrapper.firstChild);

    const $ = (id) => document.getElementById(id);
    const refs = {
      fileInput: $("fileInput"), folderInput: $("folderInput"), entrySelect: $("entrySelect"),
      builtinSelect: $("builtinSelect"), loadBuiltinBtn: $("loadBuiltinBtn"), refreshBuiltinBtn: $("refreshBuiltinBtn"),
      runBtn: $("runBtn"), stopBtn: $("stopBtn"), downloadBtn: $("downloadBtn"), clearBtn: $("clearBtn"),
      sandbox: $("sandbox"), canvasContainer: $("canvasContainer"), logsEl: $("logs"),
      runnerViewport: $("runnerViewport"), mainDashboard: $("mainDashboard"), backBtn: $("backBtn"),
      viewActiveBtn: $("viewActiveBtn"), fullscreenBtn: $("fullscreenBtn"), toggleLogsBtn: $("toggleLogsBtn"),
      logsDrawer: $("logsDrawer"), closeLogsBtn: $("closeLogsBtn"),
      resetSandbox() {
        const fresh = document.createElement("iframe");
        fresh.id = "sandbox";
        fresh.className = refs.sandbox.className;
        fresh.setAttribute("sandbox", SANDBOX_ATTR);
        refs.sandbox.replaceWith(fresh);
        refs.sandbox = fresh;
        return fresh;
      }
    };
    return refs;
  })();
  //#endregion

  //#region 3: LoggingAndConsoleManager
  const Logger = (() => {
    let logBuf = [], raf = null;

    const ts = () => {
      const d = new Date();
      return d.toTimeString().split(" ")[0] + "." + String(d.getMilliseconds()).padStart(3, "0");
    };

    const formatVal = (v, seen = new WeakSet()) => {
      if (v === null) return "null";
      if (v === undefined) return "undefined";
      if (typeof v === "string") return v;
      if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint" || typeof v === "symbol") return String(v);
      if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
      if (typeof v === "function") return `[Function: ${v.name || "anonymous"}]`;
      if (typeof v === "object") {
        if (seen.has(v)) return "[Circular]";
        seen.add(v);
        try {
          return JSON.stringify(v, (_, val) => {
            if (typeof val === "bigint") return `${val}n`;
            if (typeof val === "symbol") return String(val);
            if (typeof val === "function") return `[Function: ${val.name || "anonymous"}]`;
            if (val instanceof Error) return { name: val.name, message: val.message, stack: val.stack };
            if (val instanceof Map) return { __type: "Map", entries: [...val.entries()] };
            if (val instanceof Set) return { __type: "Set", values: [...val.values()] };
            if (val instanceof RegExp) return val.toString();
            if (typeof val === "object" && val !== null) {
              if (seen.has(val) && val !== v) return "[Circular]";
              seen.add(val);
            }
            return val;
          });
        } catch {
          return Object.prototype.toString.call(v);
        }
      }
      return String(v);
    };

    const flush = () => {
      if (!logBuf.length) return;
      const comb = DOM.logsEl.textContent + logBuf.join("\n") + "\n";
      DOM.logsEl.textContent = comb.length > 250000 ? "...[truncated]...\n" + comb.slice(-250000) : comb;
      logBuf = [];
      raf = null;
      DOM.logsEl.scrollTop = DOM.logsEl.scrollHeight;
    };

    const log = (m, level = "") => {
      const raw = String(m ?? "").replace(/\n$/, "");
      if (!raw) return;
      const hasBracket = /^\[[A-Z0-9_:-]+\]/i.test(raw);
      const tag = level ? `[${level.toUpperCase()}] ` : hasBracket ? "" : "[SYS] ";
      const prefix = `[${ts()}] ${tag}`;
      const indent = " ".repeat(prefix.length);
      const lines = raw.split("\n").map((line, i) => (i === 0 ? `${prefix}${line}` : `${indent}${line}`));
      logBuf.push(lines.join("\n"));
      raf = raf || requestAnimationFrame(flush);
    };

    const clear = () => {
      logBuf = [];
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      DOM.logsEl.textContent = "";
    };

    window.addEventListener("message", ({ data }) => {
      if (data?.type === "SANDBOX_LOG") {
        const lvl = String(data.level || "LOG").toUpperCase();
        const msgs = Array.isArray(data.messages) ? data.messages.map((x) => formatVal(x)) : [formatVal(data.messages ?? "")];
        log(msgs.join(" "), lvl);
      }
    });

    window.addEventListener("error", (e) => {
      if (e.target && e.target !== window) {
        const el = e.target;
        const src = el.src || el.href || "";
        if (src) log(`Host resource failed to load: <${el.tagName?.toLowerCase() || "asset"}> ${src}`, "HOST_WARN");
        return;
      }
      const loc = e.filename ? ` (${e.filename}:${e.lineno}:${e.colno})` : "";
      log(`Host Uncaught Error: ${e.message || e}${loc}${e.error?.stack ? "\n" + e.error.stack : ""}`, "HOST_ERR");
    }, true);

    window.addEventListener("unhandledrejection", (e) => {
      const r = e.reason;
      log(`Host Unhandled Promise Rejection: ${r?.stack || r?.message || formatVal(r)}`, "HOST_ERR");
    });

    return { log, flush, clear, formatVal };
  })();
  //#endregion

  //#region 4: FileSystemAndPathUtilities
  const FSUtils = (() => {
    const IGNORED = /(?:^|\/)(?:node_modules|\.git|dist|build|\.next|coverage|out|\.vscode|\.idea|__pycache__|__MACOSX|\.venv|venv|\.pytest_cache|\.mypy_cache)\//i;
    const TEXT_EXTS = /\.(?:py|pyi|txt|csv|json|html?|xml|md|sql|toml|ya?ml|ini|cfg|glsl|vert|frag|wgsl|env|lock|[jt]sx?|mjs|cjs|qjs|css|svg)$/i;
    const RUNNABLE_EXTS = /\.(?:py|html?|[jt]sx?|mjs|cjs|zip)$/i;
    const EXTS = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs", ".json", ".css", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
    const MIME = {
      png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
      ico: "image/x-icon", avif: "image/avif", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf",
      otf: "font/otf", wasm: "application/wasm", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
      mp4: "video/mp4", webm: "video/webm"
    };
    const ALL_MIME = {
      ...MIME,
      css: "text/css; charset=utf-8",
      js: "application/javascript; charset=utf-8",
      mjs: "application/javascript; charset=utf-8",
      cjs: "application/javascript; charset=utf-8",
      ts: "text/typescript; charset=utf-8",
      tsx: "text/typescript; charset=utf-8",
      jsx: "text/javascript; charset=utf-8",
      json: "application/json; charset=utf-8",
      html: "text/html; charset=utf-8",
      htm: "text/html; charset=utf-8",
      svg: "image/svg+xml; charset=utf-8",
      py: "text/x-python; charset=utf-8",
      pyi: "text/x-python; charset=utf-8",
      txt: "text/plain; charset=utf-8",
      md: "text/markdown; charset=utf-8",
      csv: "text/csv; charset=utf-8",
      xml: "application/xml; charset=utf-8",
      toml: "application/toml; charset=utf-8",
      yaml: "text/yaml; charset=utf-8",
      yml: "text/yaml; charset=utf-8"
    };

    const getMime = (path = "") => {
      const ext = path.split(".").pop()?.toLowerCase() ?? "";
      return ALL_MIME[ext] || "application/octet-stream";
    };

    const isPy = (n = "") => /\.py$/i.test(n);
    const isHtml = (n = "") => /\.html?$/i.test(n);
    const isTsOrJs = (n = "") => /\.(?:[jt]sx?|mjs|cjs)$/i.test(n);
    const isZip = (n = "") => /\.zip$/i.test(n);
    const isRunnable = (n = "") => RUNNABLE_EXTS.test(n);
    const toStr = (c) => (typeof c === "string" ? c : new TextDecoder().decode(c));

    const detectLangLabel = (name = "") => {
      const n = name.toLowerCase();
      if (n.endsWith(".py")) return "Python";
      if (n.endsWith(".ts") || n.endsWith(".tsx")) return "TypeScript";
      if (n.endsWith(".js") || n.endsWith(".jsx") || n.endsWith(".mjs")) return "JavaScript";
      if (n.endsWith(".html") || n.endsWith(".htm")) return "HTML";
      if (n.endsWith(".zip")) return "Archive";
      return "Project";
    };

    const sanitizePath = (p = "") => {
      p = p.replace(/\\/g, "/").replace(/^\/+/, "");
      if (!p || IGNORED.test(p)) return "";
      const out = [];
      for (const x of p.split("/")) {
        if (!x || x === ".") continue;
        if (x === ".." || x === ".DS_Store" || x === "__MACOSX") return "";
        out.push(x);
      }
      return out.join("/");
    };

    const toB64 = (u8) => {
      let b = "";
      for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      return btoa(b);
    };

    const toBase64 = (b) => new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result.split(",")[1]);
      r.onerror = rej;
      r.readAsDataURL(b instanceof Blob ? b : new Blob([b]));
    });

    const normPath = (p) => {
      const s = [];
      for (const seg of p.split("/")) if (seg && seg !== ".") seg === ".." ? s.pop() : s.push(seg);
      return (p.startsWith("/") ? "/" : "") + s.join("/") || (p.startsWith("/") ? "/" : ".");
    };

    const joinPath = (...ps) => normPath(ps.filter(Boolean).join("/"));
    const splitQuery = (p = "") => {
      const q = p.indexOf("?"), h = p.indexOf("#"), cut = q > -1 && h > -1 ? Math.min(q, h) : Math.max(q, h);
      return { cleanPath: cut > -1 ? p.slice(0, cut) : p, query: q > -1 ? p.slice(q, h > q ? h : undefined) : "" };
    };

    const getDir = (p) => {
      const n = normPath(splitQuery(p).cleanPath), i = n.lastIndexOf("/");
      return i < 0 ? "." : i === 0 ? "/" : n.slice(0, i);
    };

    const resolvePath = (base, rel) => {
      const c = splitQuery(rel).cleanPath;
      return c.startsWith("/") ? c.replace(/^\/+/, "") : normPath([...base.split("/").slice(0, -1), c].join("/")).replace(/^\/+/, "");
    };

    const findFile = (files, p) => {
      const cp = splitQuery(p).cleanPath, clean = cp.replace(/^\/workspace\//, "").replace(/^\/+/, "");
      for (const ext of EXTS)
        for (const k of ["/workspace/" + clean, cp, clean, "/" + clean])
          if (Object.hasOwn(files, k + ext)) return { path: "/workspace/" + clean + ext, content: files[k + ext] };
      return null;
    };

    const toFileMap = (files) => Object.fromEntries(files.flatMap((f) => {
      const k = f.name.replaceAll("\\", "/").replace(/^\/+/, "");
      return [[k, f.content], ["/" + k, f.content], ["/workspace/" + k, f.content]];
    }));

    const isReactProj = (files) =>
      Object.keys(files).some((p) => /\.[jt]sx$/i.test(p)) ||
      Object.values(files).some((c) => typeof c === "string" && /(?:["']react["']|React\.|react\/)/.test(c));

    const stripRoot = (paths) => {
      const seg = paths[0]?.includes("/") ? paths[0].split("/")[0] + "/" : "";
      return seg && paths.every((p) => p.startsWith(seg)) ? seg : "";
    };

    const safeJson = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

    const buildVfsPayload = (files = []) => {
      const out = {};
      for (const f of files) {
        const name = sanitizePath(f.name);
        if (!name) continue;
        if (typeof f.content === "string") {
          out[name] = { t: 1, d: f.content, m: getMime(name) };
        } else {
          const u8 = f.content instanceof Uint8Array ? f.content : new Uint8Array(f.content || 0);
          out[name] = { t: 0, d: toB64(u8), m: getMime(name) };
        }
      }
      return out;
    };

    return {
      TEXT_EXTS, MIME, ALL_MIME, getMime, isPy, isHtml, isTsOrJs, isZip, isRunnable, detectLangLabel, toStr, sanitizePath, toB64,
      toBase64, normPath, joinPath, splitQuery, getDir, resolvePath, findFile, toFileMap, isReactProj, stripRoot, safeJson, buildVfsPayload
    };
  })();
  //#endregion

  //#region 5: TypeScriptAndBundlerModule
  const Bundler = (() => {
    let esbuildInit = null;

    const SHIM_R = 'const R=globalThis.React||(typeof window<"u"&&window.React)||{};export default R;export const{Children,Component,Fragment,Profiler,PureComponent,StrictMode,Suspense,act,cloneElement,createContext,createElement,createFactory,createRef,forwardRef,isValidElement,lazy,memo,startTransition,unstable_act,unstable_batchedUpdates,useCallback,useContext,useDebugValue,useDeferredValue,useEffect,useId,useImperativeHandle,useInsertionEffect,useLayoutEffect,useMemo,useReducer,useRef,useState,useSyncExternalStore,useTransition,version}=R;';
    const SHIM_RX = 'const R=globalThis.React||(typeof window<"u"&&window.React)||{};export const Fragment=R.Fragment,jsx=(t,p,k)=>(globalThis.React||R).createElement(t,k!==undefined?{...p,key:k}:p),jsxs=jsx,jsxDEV=jsx;';
    const SHIM_RD = 'const RD=globalThis.ReactDOM||(typeof window<"u"&&window.ReactDOM)||{};export default RD;export const createRoot=(...a)=>RD.createRoot(...a),hydrateRoot=(...a)=>RD.hydrateRoot(...a),render=(...a)=>RD.render(...a),{hydrate,createPortal,findDOMNode,unmountComponentAtNode,flushSync,unstable_batchedUpdates,version}=RD;';

    const replaceImportMetaUrlsOutsideStrings = (code, virtualUrlLiteral) => {
      if (!code.includes("import.meta.url")) return code;
      let out = "", i = 0, n = code.length;
      while (i < n) {
        const ch = code[i];
        if (ch === "'" || ch === '"' || ch === "`") {
          const q = ch;
          let j = i + 1;
          while (j < n) {
            if (code[j] === "\\") { j += 2; continue; }
            if (q === "`" && code[j] === "$" && code[j + 1] === "{") {
              out += code.slice(i, j + 2);
              i = j + 2;
              let depth = 1;
              while (i < n && depth > 0) {
                if (code[i] === "{") depth++;
                else if (code[i] === "}") depth--;
                else if (code.startsWith("import.meta.url", i)) {
                  out += virtualUrlLiteral;
                  i += 15;
                  continue;
                }
                out += code[i++];
              }
              j = i;
              continue;
            }
            if (code[j] === q) { j++; break; }
            j++;
          }
          out += code.slice(i, j);
          i = j;
        } else if (code[i] === "/" && code[i + 1] === "/") {
          const end = code.indexOf("\n", i);
          const j = end === -1 ? n : end + 1;
          out += code.slice(i, j);
          i = j;
        } else if (code[i] === "/" && code[i + 1] === "*") {
          const end = code.indexOf("*/", i + 2);
          const j = end === -1 ? n : end + 2;
          out += code.slice(i, j);
          i = j;
        } else if (code.startsWith("import.meta.url", i) && !/[a-zA-Z0-9_$]/.test(code[i - 1] || "") && !/[a-zA-Z0-9_$]/.test(code[i + 15] || "")) {
          out += virtualUrlLiteral;
          i += 15;
        } else {
          out += ch;
          i++;
        }
      }
      return out;
    };

    const transformImportMetaUrls = (code, relPath = "") => {
      if (!code.includes("import.meta.url")) return code;
      const imps = [];
      let out = code.replace(/new\s+URL\(\s*(['"`])(\.\.?\/[^'"`]+)\1\s*,\s*import\.meta\.url\s*\)/g, (_, q, rel) => {
        const id = `__vfs_asset_url_${imps.length}__`;
        imps.push(`import ${id} from ${JSON.stringify(rel + (rel.includes("?") ? "&" : "?") + "url")};`);
        return `new URL(${id})`;
      });
      const virtualUrl = JSON.stringify("https://vfs.local/" + relPath.replace(/^\/+/, ""));
      out = replaceImportMetaUrlsOutsideStrings(out, virtualUrl);
      return imps.length ? imps.join("\n") + "\n" + out : out;
    };

    function wrapWorkerEsm(code) {
      if (code.includes("function __runWorker__(")) return code;
      const imps = [];
      const body = code
        .replace(/^\s*import\s+(?:["'][^"']+["']|[^"';]+\s+from\s+["'][^"']+["'])\s*;?/gm, (m) => (imps.push(m), ""))
        .replace(/^\s*export\s*\{[^}]*\}\s*;?\s*$/gm, "")
        .replace(/^\s*export\s+default\s+/gm, "const __worker_default__ = ");
      return imps.join("\n") + "\nexport default async function __runWorker__(self,globalThis,postMessage,addEventListener,removeEventListener,close){\nlet onmessage=null,onerror=null;\n" + body + "\nif(typeof onmessage==='function'&&!self.onmessage)self.onmessage=onmessage;\nif(typeof onerror==='function'&&!self.onerror)self.onerror=onerror;\n}";
    }

    async function bundleCode(entryPath, files, { isWorker = false, format = "esm" } = {}) {
      if (!esbuildInit) {
        const tInit = performance.now();
        Logger.log("Initializing esbuild-wasm (v0.28.2)...", "BUNDLE");
        esbuildInit = esbuild.initialize({ wasmURL: "https://esm.sh/esbuild-wasm@0.28.2/esbuild.wasm", worker: true })
          .then(() => Logger.log(`esbuild-wasm initialized in ${(performance.now() - tInit).toFixed(0)}ms`, "BUNDLE"))
          .catch((e) => { esbuildInit = null; throw e; });
      }
      await esbuildInit;
      const isReact = FSUtils.isReactProj(files);
      const resolvedExternals = new Set();
      const loadedVfsFiles = [];

      const res = await esbuild.build({
        entryPoints: [entryPath], bundle: true, write: false, format, outfile: "bundle.js",
        jsx: isReact ? "automatic" : undefined,
        define: { "process.env.NODE_ENV": '"development"', global: "globalThis" },
        plugins: [{
          name: "vfs",
          setup(b) {
            b.onResolve({ filter: /.*/ }, (a) => {
              const { cleanPath: cp, query: q } = FSUtils.splitQuery(a.path);
              if (cp === "react" || cp === "react/index" || cp === "react/index.js") return { path: "__r__", namespace: "vfs" };
              if (cp.startsWith("react/jsx-")) return { path: "__rx__", namespace: "vfs" };
              if (cp === "react-dom" || cp.startsWith("react-dom/")) return { path: "__rd__", namespace: "vfs" };
              if (a.kind === "entry-point") {
                const t = cp.startsWith("/workspace") ? cp : FSUtils.joinPath("/workspace", cp);
                return { path: (FSUtils.findFile(files, t)?.path ?? t) + q, namespace: "vfs" };
              }
              if (/^(?:https?:|data:|blob:)/i.test(a.path)) {
                resolvedExternals.add(a.path);
                return { path: a.path, external: true };
              }
              if (/^\.\.?\//.test(cp)) {
                const r = FSUtils.normPath(FSUtils.joinPath(a.importer ? FSUtils.getDir(a.importer) : "/workspace", cp));
                return { path: (FSUtils.findFile(files, r)?.path ?? r) + q, namespace: "vfs" };
              }
              if (/^[@~]\//.test(cp)) {
                const m = FSUtils.findFile(files, FSUtils.joinPath("/workspace/src", cp.slice(2))) ?? FSUtils.findFile(files, FSUtils.joinPath("/workspace", cp.slice(2)));
                return m ? { path: m.path + q, namespace: "vfs" } : { errors: [{ text: `Cannot resolve alias: ${a.path}` }] };
              }
              const loc = FSUtils.findFile(files, FSUtils.joinPath("/workspace", cp));
              if (loc) return { path: loc.path + q, namespace: "vfs" };
              const extQ = isReact && !a.path.includes("external=") ? (a.path.includes("?") ? "&" : "?") + "external=react,react-dom" : "";
              const cdnUrl = `https://esm.sh/${a.path}${extQ}`;
              resolvedExternals.add(cdnUrl);
              return { path: cdnUrl, external: true };
            });

            b.onLoad({ filter: /.*/, namespace: "vfs" }, async (a) => {
              if (a.path === "__r__") return { contents: SHIM_R, loader: "js" };
              if (a.path === "__rx__") return { contents: SHIM_RX, loader: "js" };
              if (a.path === "__rd__") return { contents: SHIM_RD, loader: "js" };

              const { cleanPath, query } = FSUtils.splitQuery(a.path);
              const params = new URLSearchParams(query.replace(/^\?/, ""));
              const m = FSUtils.findFile(files, cleanPath);
              if (!m) return { errors: [{ text: `Module not found: ${cleanPath}` }] };

              const relPath = m.path.replace(/^\/workspace\//, "");
              loadedVfsFiles.push(relPath);
              const ext = m.path.split(".").pop()?.toLowerCase() ?? "";
              const raw = FSUtils.toStr(m.content);

              if (params.has("raw")) return { contents: raw, loader: "text" };
              if (params.has("worker") || params.has("sharedworker") || (params.has("url") && FSUtils.isTsOrJs(m.path))) {
                Logger.log(`Bundling Web Worker module: ${m.path}`, "WORKER");
                const wCode = JSON.stringify(await bundleCode(m.path, files, { isWorker: true }));
                return {
                  contents: params.has("url")
                    ? `const c=${wCode},u=URL.createObjectURL(new Blob([c],{type:"application/javascript"}));globalThis.__vfsWorkerCodeMap?.set(u,c);export default u;`
                    : `export default function(o){return globalThis.__createVirtualWorker(${wCode},o);}`,
                  loader: "js"
                };
              }
              if (params.has("url")) {
                const mime = FSUtils.getMime(m.path);
                if (Object.hasOwn(FSUtils.MIME, ext)) {
                  const u8 = m.content instanceof Uint8Array ? m.content : new TextEncoder().encode(raw);
                  return { contents: `export default "data:${mime};base64,${FSUtils.toB64(u8)}";`, loader: "js" };
                }
                return {
                  contents: `export default URL.createObjectURL(new Blob([${JSON.stringify(raw)}],{type:${JSON.stringify(mime)}}));`,
                  loader: "js"
                };
              }
              if (ext === "css") {
                const c = JSON.stringify(raw);
                return {
                  contents: `if(typeof document<"u")document.head.appendChild(Object.assign(document.createElement("style"),{textContent:${c}}));export default ${c};`,
                  loader: "js"
                };
              }
              if (ext === "svg") return { contents: `export default ${JSON.stringify("data:image/svg+xml;charset=utf-8," + encodeURIComponent(raw))};`, loader: "js" };
              if (Object.hasOwn(FSUtils.MIME, ext)) {
                const u8 = m.content instanceof Uint8Array ? m.content : new TextEncoder().encode(raw);
                return { contents: `export default "data:${FSUtils.MIME[ext]};base64,${FSUtils.toB64(u8)}";`, loader: "js" };
              }
              if (/^(?:txt|md|csv|html?|xml|py|pyi|toml|ya?ml|ini|cfg|glsl|vert|frag|wgsl|sql)$/.test(ext)) return { contents: raw, loader: "text" };
              return { contents: FSUtils.isTsOrJs(m.path) ? transformImportMetaUrls(raw, relPath) : raw, loader: /^(?:tsx?|jsx|json)$/.test(ext) ? ext : "js" };
            });
          }
        }]
      });

      if (res.warnings?.length) {
        for (const w of res.warnings) {
          const loc = w.location ? `${w.location.file}:${w.location.line}:${w.location.column}: ` : "";
          Logger.log(`esbuild warning: ${loc}${w.text}`, "WARN");
        }
      }
      if (resolvedExternals.size) {
        Logger.log(`Resolved ${resolvedExternals.size} external CDN module(s): ${[...resolvedExternals].join(", ")}`, "BUNDLE");
      }
      const out = res.outputFiles[0].text;
      Logger.log(
        `Compiled ${loadedVfsFiles.length} VFS module(s) (${loadedVfsFiles.join(", ")}) -> ${(out.length / 1024).toFixed(1)} KB${isReact ? " [JSX/React enabled]" : ""}`,
        "BUNDLE"
      );
      return isWorker ? wrapWorkerEsm(out) : out;
    }

    function createSandboxHtml(codeOrHtml, isHtmlEntry = false, isReactProject = true, vfsContext = null) {
      const vfsFilesJson = FSUtils.safeJson(vfsContext?.files ? FSUtils.buildVfsPayload(vfsContext.files) : {});
      const vfsBaseDirJson = FSUtils.safeJson((vfsContext?.baseDir || "").replace(/^\/+|\/+$/g, ""));

      const harness = `<script>(() => {
        const sendLog = (level, messages) => {
          try { parent.postMessage({ type: "SANDBOX_LOG", level, messages }, "*"); } catch {}
        };
        const fmt = (v, depth = 0, seen = new WeakSet()) => {
          if (v === null) return "null";
          if (v === undefined) return "undefined";
          if (typeof v === "string") return depth > 0 ? JSON.stringify(v) : v;
          if (typeof v === "number" || typeof v === "boolean" || typeof v === "symbol") return String(v);
          if (typeof v === "bigint") return v.toString() + "n";
          if (typeof v === "function") return "[Function: " + (v.name || "anonymous") + "]";
          if (v instanceof Error) return v.stack || (v.name + ": " + v.message);
          if (v instanceof Date) return v.toISOString();
          if (v instanceof RegExp) return v.toString();
          if (typeof Element !== "undefined" && v instanceof Element) {
            const id = v.id ? "#" + v.id : "";
            const cls = typeof v.className === "string" && v.className.trim() ? "." + v.className.trim().split(/\\s+/).join(".") : "";
            return "<" + v.tagName.toLowerCase() + id + cls + ">";
          }
          if (v instanceof ArrayBuffer) return "ArrayBuffer(" + v.byteLength + ")";
          if (ArrayBuffer.isView(v)) return v.constructor.name + "(" + v.byteLength + " bytes)";
          if (typeof v === "object") {
            if (seen.has(v)) return "[Circular]";
            if (depth > 3) return Object.prototype.toString.call(v);
            seen.add(v);
            if (v instanceof Map) {
              const entries = [...v.entries()].slice(0, 50).map(([k, val]) => fmt(k, depth + 1, seen) + " => " + fmt(val, depth + 1, seen));
              return "Map(" + v.size + ") { " + entries.join(", ") + " }";
            }
            if (v instanceof Set) {
              const vals = [...v.values()].slice(0, 50).map((val) => fmt(val, depth + 1, seen));
              return "Set(" + v.size + ") { " + vals.join(", ") + " }";
            }
            if (Array.isArray(v)) {
              const items = v.slice(0, 100).map((item) => fmt(item, depth + 1, seen));
              return "[" + items.join(", ") + (v.length > 100 ? ", ...+" + (v.length - 100) + " more" : "") + "]";
            }
            try {
              const keys = Object.keys(v);
              const pairs = keys.slice(0, 50).map((k) => k + ": " + fmt(v[k], depth + 1, seen));
              return "{ " + pairs.join(", ") + (keys.length > 50 ? ", ..." : "") + " }";
            } catch {
              return Object.prototype.toString.call(v);
            }
          }
          return String(v);
        };

        try { localStorage.getItem("__t"); } catch {
          const ms = () => { let s = {}; return { getItem: k => Object.hasOwn(s, k) ? s[k] : null, setItem: (k, v) => { s[k] = String(v); }, removeItem: k => { delete s[k]; }, clear: () => { s = {}; }, key: i => Object.keys(s)[i] ?? null, get length() { return Object.keys(s).length; } }; };
          try { Object.defineProperty(window, "localStorage", { value: ms(), configurable: true }); Object.defineProperty(window, "sessionStorage", { value: ms(), configurable: true }); } catch {}
        }

        const __VFS_FILES__ = ${vfsFilesJson};
        const __VFS_BASE_DIR__ = ${vfsBaseDirJson};
        const __VFS_ORIGIN__ = "https://vfs.local";
        const __VFS_BASE__ = __VFS_BASE_DIR__ ? (__VFS_ORIGIN__ + "/" + __VFS_BASE_DIR__ + "/") : (__VFS_ORIGIN__ + "/");
        const __VFS_BLOB_CACHE__ = new Map();
        window.__VFS_FILES__ = __VFS_FILES__;

        const OrigURL = window.URL;
        const origCreateObjURL = OrigURL.createObjectURL.bind(OrigURL);
        window.__vfsWorkerCodeMap = new Map();
        window.__vfsBlobMap = new Map();
        window.__vfsWorkerModuleCache = new Map();

        class PatchedURL extends OrigURL {
          constructor(url, base) {
            if (base !== undefined) {
              const b = typeof base === "string" ? base : String(base?.href ?? base);
              if (b.startsWith("about:")) base = __VFS_BASE__;
            }
            super(url, base);
          }
        }
        PatchedURL.createObjectURL = (o) => {
          const u = origCreateObjURL(o);
          if (o instanceof Blob) window.__vfsBlobMap.set(u, o);
          return u;
        };
        window.URL = PatchedURL;

        const isRelativeLike = (s) => typeof s === "string" && s.length > 0 && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s);
        const lookupVfs = (rawUrl) => {
          if (!rawUrl || typeof rawUrl !== "string") return null;
          let parsed = null;
          try {
            if (isRelativeLike(rawUrl)) {
              parsed = new OrigURL(rawUrl, __VFS_BASE__);
            } else if (rawUrl.startsWith(__VFS_ORIGIN__)) {
              parsed = new OrigURL(rawUrl);
            } else if (rawUrl.startsWith("about:srcdoc")) {
              const suffix = rawUrl.slice("about:srcdoc".length);
              if (suffix && !suffix.startsWith("#")) parsed = new OrigURL(suffix.replace(/^\/+/, ""), __VFS_BASE__);
            }
          } catch { return null; }
          if (!parsed || parsed.origin !== __VFS_ORIGIN__) return null;
          const p = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
          const cands = [p];
          if (p.startsWith("workspace/")) cands.push(p.slice("workspace/".length));
          if (__VFS_BASE_DIR__) {
            if (!p.startsWith(__VFS_BASE_DIR__ + "/")) cands.push(__VFS_BASE_DIR__ + "/" + p);
            else cands.push(p.slice(__VFS_BASE_DIR__.length + 1));
          }
          for (const k of cands) {
            if (Object.hasOwn(__VFS_FILES__, k)) return { key: k, entry: __VFS_FILES__[k], url: parsed.href };
          }
          return { key: p, entry: null, url: parsed.href, isVfsMiss: true };
        };

        const vfsBytes = (entry) => {
          if (entry.t === 1) return new TextEncoder().encode(entry.d);
          const bin = atob(entry.d);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return u8;
        };

        const vfsText = (entry) => entry.t === 1 ? entry.d : new TextDecoder().decode(vfsBytes(entry));

        const getVfsBlobUrl = (rawUrl) => {
          const hit = lookupVfs(rawUrl);
          if (!hit || !hit.entry) return null;
          if (!__VFS_BLOB_CACHE__.has(hit.key)) {
            const data = hit.entry.t === 1 ? hit.entry.d : vfsBytes(hit.entry);
            __VFS_BLOB_CACHE__.set(hit.key, origCreateObjURL(new Blob([data], { type: hit.entry.m || "application/octet-stream" })));
          }
          return __VFS_BLOB_CACHE__.get(hit.key);
        };

        const OrigRequest = window.Request;
        if (OrigRequest) {
          window.Request = class extends OrigRequest {
            constructor(input, init) {
              if (typeof input === "string" && isRelativeLike(input)) {
                input = new OrigURL(input, __VFS_BASE__).href;
              }
              super(input, init);
            }
          };
        }

        const origSetAttr = Element.prototype.setAttribute;
        Element.prototype.setAttribute = function(name, value) {
          if ((name === "href" || name === "src") && typeof value === "string") {
            const tag = this.tagName;
            if (tag === "LINK" || tag === "SCRIPT" || tag === "IMG" || tag === "AUDIO" || tag === "VIDEO" || tag === "SOURCE") {
              const bu = getVfsBlobUrl(value);
              if (bu) value = bu;
            }
          }
          return origSetAttr.call(this, name, value);
        };

        for (const [Proto, prop] of [
          [window.HTMLLinkElement?.prototype, "href"],
          [window.HTMLScriptElement?.prototype, "src"],
          [window.HTMLImageElement?.prototype, "src"],
          [window.HTMLMediaElement?.prototype, "src"],
          [window.HTMLSourceElement?.prototype, "src"]
        ]) {
          if (!Proto) continue;
          const desc = Object.getOwnPropertyDescriptor(Proto, prop);
          if (desc?.configurable && desc.set && desc.get) {
            try {
              Object.defineProperty(Proto, prop, {
                configurable: true,
                enumerable: desc.enumerable,
                get: desc.get,
                set(val) {
                  if (typeof val === "string") {
                    const bu = getVfsBlobUrl(val);
                    if (bu) val = bu;
                  }
                  return desc.set.call(this, val);
                }
              });
            } catch {}
          }
        }

        let groupDepth = 0;
        const counts = new Map(), timers = new Map();
        const pad = () => groupDepth > 0 ? "  ".repeat(groupDepth) : "";

        for (const l of ["log", "info", "warn", "error", "debug"]) {
          const o = console[l];
          console[l] = (...a) => {
            sendLog(l.toUpperCase(), [pad() + a.map(v => fmt(v)).join(" ")]);
            o?.apply(console, a);
          };
        }
        const origTrace = console.trace;
        console.trace = (...a) => {
          const stack = (new Error().stack || "").split("\\n").slice(2).join("\\n");
          sendLog("TRACE", [pad() + (a.length ? a.map(v => fmt(v)).join(" ") + "\\n" : "console.trace()\\n") + stack]);
          origTrace?.apply(console, a);
        };
        const origDir = console.dir;
        console.dir = (obj, ...a) => {
          sendLog("DIR", [pad() + fmt(obj)]);
          origDir?.call(console, obj, ...a);
        };
        const origTable = console.table;
        console.table = (data, cols) => {
          sendLog("TABLE", [pad() + fmt(data)]);
          origTable?.call(console, data, cols);
        };
        const origAssert = console.assert;
        console.assert = (cond, ...a) => {
          if (!cond) sendLog("ASSERT", [pad() + "Assertion failed: " + (a.length ? a.map(v => fmt(v)).join(" ") : "console.assert")]);
          origAssert?.call(console, cond, ...a);
        };
        console.count = (label = "default") => {
          const k = String(label), n = (counts.get(k) || 0) + 1;
          counts.set(k, n);
          sendLog("COUNT", [pad() + k + ": " + n]);
        };
        console.countReset = (label = "default") => { counts.delete(String(label)); };
        console.time = (label = "default") => { timers.set(String(label), performance.now()); };
        console.timeLog = (label = "default", ...a) => {
          const k = String(label), t0 = timers.get(k);
          if (t0 !== undefined) sendLog("TIMER", [pad() + k + ": " + (performance.now() - t0).toFixed(2) + "ms" + (a.length ? " " + a.map(v => fmt(v)).join(" ") : "")]);
          else sendLog("WARN", [pad() + "Timer '" + k + "' does not exist"]);
        };
        console.timeEnd = (label = "default") => {
          const k = String(label), t0 = timers.get(k);
          if (t0 !== undefined) {
            timers.delete(k);
            sendLog("TIMER", [pad() + k + ": " + (performance.now() - t0).toFixed(2) + "ms"]);
          } else sendLog("WARN", [pad() + "Timer '" + k + "' does not exist"]);
        };
        console.group = (...a) => {
          sendLog("GROUP", [pad() + "▼ " + (a.length ? a.map(v => fmt(v)).join(" ") : "console.group")]);
          groupDepth = Math.min(groupDepth + 1, 10);
        };
        console.groupCollapsed = (...a) => {
          sendLog("GROUP", [pad() + "▶ " + (a.length ? a.map(v => fmt(v)).join(" ") : "console.groupCollapsed")]);
          groupDepth = Math.min(groupDepth + 1, 10);
        };
        console.groupEnd = () => { groupDepth = Math.max(0, groupDepth - 1); };
        const origClear = console.clear;
        console.clear = () => { sendLog("CONSOLE", ["Console cleared by script"]); origClear?.call(console); };

        window.addEventListener("error", (e) => {
          if (e.target && e.target !== window) {
            const el = e.target;
            const src = el.src || el.href || "";
            sendLog("RES_ERR", ["Failed to load <" + (el.tagName || "resource").toLowerCase() + ">: " + (src || "(inline)")]);
            return;
          }
          const loc = e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ":" + e.colno + ")" : "";
          const stack = e.error?.stack ? "\\n" + e.error.stack : "";
          sendLog("UNCAUGHT_ERR", [(e.message || String(e)) + loc + stack]);
        }, true);

        window.addEventListener("unhandledrejection", (e) => {
          const r = e.reason;
          sendLog("UNHANDLED_PROMISE", [r instanceof Error ? (r.stack || r.message) : fmt(r)]);
        });

        window.addEventListener("securitypolicyviolation", (e) => {
          sendLog("CSP_ERR", ["Blocked '" + e.blockedURI + "' by directive '" + e.violatedDirective + "'"]);
        });

        if (typeof window.fetch === "function") {
          const origFetch = window.fetch.bind(window);
          window.fetch = async (input, init) => {
            const method = (init?.method || (input instanceof OrigRequest ? input.method : "GET")).toUpperCase();
            const rawUrl = typeof input === "string" ? input : (input instanceof URL ? input.href : (input?.url || String(input)));
            const hit = lookupVfs(rawUrl);
            if (hit) {
              if (hit.entry) {
                const body = hit.entry.t === 1 ? hit.entry.d : vfsBytes(hit.entry);
                const res = new Response(body, { status: 200, statusText: "OK", headers: { "Content-Type": hit.entry.m || "application/octet-stream" } });
                try { Object.defineProperty(res, "url", { value: hit.url }); } catch {}
                return res;
              }
              const vfsCount = Object.keys(__VFS_FILES__).length;
              sendLog("NET_WARN", [method + " " + rawUrl + " -> 404 Not Found (VFS miss: '" + hit.key + "', mounted=" + vfsCount + ")"]);
              return new Response("Not Found", { status: 404, statusText: "Not Found" });
            }
            const shortUrl = rawUrl.startsWith("data:") ? rawUrl.slice(0, 48) + "..." : rawUrl;
            const t0 = performance.now();
            try {
              const res = await origFetch(input, init);
              const dt = (performance.now() - t0).toFixed(0);
              sendLog(res.ok ? "NET" : "NET_WARN", [method + " " + shortUrl + " -> " + res.status + " " + res.statusText + " (" + dt + "ms)"]);
              return res;
            } catch (err) {
              const dt = (performance.now() - t0).toFixed(0);
              sendLog("NET_ERR", [method + " " + shortUrl + " -> FAILED (" + dt + "ms): " + (err?.message || err)]);
              throw err;
            }
          };
        }

        if (typeof XMLHttpRequest !== "undefined") {
          const origOpen = XMLHttpRequest.prototype.open;
          const origSend = XMLHttpRequest.prototype.send;
          XMLHttpRequest.prototype.open = function(method, url, asyncFlag = true, ...rest) {
            this.__xhrMeta = { method: String(method || "GET").toUpperCase(), url: String(url || ""), async: asyncFlag !== false };
            const hit = lookupVfs(this.__xhrMeta.url);
            if (hit) {
              this.__xhrVfsHit = hit;
              return;
            }
            this.__xhrVfsHit = null;
            return origOpen.call(this, method, url, asyncFlag, ...rest);
          };
          XMLHttpRequest.prototype.send = function(...args) {
            if (this.__xhrVfsHit) {
              const xhr = this, hit = this.__xhrVfsHit;
              const complete = () => {
                const ok = Boolean(hit.entry);
                const rt = xhr.responseType || "";
                let respVal = null, respText = "";
                if (ok) {
                  if (rt === "arraybuffer") respVal = vfsBytes(hit.entry).buffer;
                  else if (rt === "blob") respVal = new Blob([hit.entry.t === 1 ? hit.entry.d : vfsBytes(hit.entry)], { type: hit.entry.m });
                  else if (rt === "json") { try { respVal = JSON.parse(vfsText(hit.entry)); } catch { respVal = null; } }
                  else { respText = vfsText(hit.entry); respVal = respText; }
                }
                for (const [k, v] of [["readyState", 4], ["status", ok ? 200 : 404], ["statusText", ok ? "OK" : "Not Found"], ["responseURL", hit.url], ["response", respVal], ["responseText", respText]]) {
                  try { Object.defineProperty(xhr, k, { configurable: true, get: () => v }); } catch {}
                }
                xhr.dispatchEvent(new Event("readystatechange"));
                xhr.dispatchEvent(new ProgressEvent("load"));
                xhr.dispatchEvent(new ProgressEvent("loadend"));
              };
              if (this.__xhrMeta?.async === false) complete();
              else queueMicrotask(complete);
              return;
            }
            const meta = this.__xhrMeta || { method: "GET", url: "(unknown)" };
            const t0 = performance.now();
            this.addEventListener("loadend", () => {
              const dt = (performance.now() - t0).toFixed(0);
              const lvl = this.status >= 200 && this.status < 400 ? "NET" : "NET_WARN";
              sendLog(lvl, ["XHR " + meta.method + " " + meta.url + " -> " + (this.status || "ERR") + " (" + dt + "ms)"]);
            }, { once: true });
            return origSend.apply(this, args);
          };
        }

        if (typeof WebSocket !== "undefined") {
          const OrigWS = window.WebSocket;
          window.WebSocket = function(url, protocols) {
            sendLog("WS", ["Connecting to " + url]);
            const ws = protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
            ws.addEventListener("open", () => sendLog("WS", ["Connected: " + url]));
            ws.addEventListener("close", (e) => sendLog("WS", ["Closed: " + url + " (code " + e.code + ")"]));
            ws.addEventListener("error", () => sendLog("WS_ERR", ["WebSocket error on " + url]));
            return ws;
          };
          window.WebSocket.prototype = OrigWS.prototype;
          Object.assign(window.WebSocket, OrigWS);
        }

        const OrigAC = window.AudioContext || window.webkitAudioContext;
        if (OrigAC) {
          const PatchedAC = function(...args) {
            const ctx = new OrigAC(...args);
            sendLog("AUDIO", ["AudioContext created (" + ctx.sampleRate + "Hz, state: " + ctx.state + ")"]);
            ctx.addEventListener("statechange", () => sendLog("AUDIO", ["AudioContext state -> " + ctx.state]));
            return ctx;
          };
          PatchedAC.prototype = OrigAC.prototype;
          try { Object.setPrototypeOf(PatchedAC, OrigAC); } catch {}
          window.AudioContext = window.webkitAudioContext = PatchedAC;
        }

        const wrapWorkerEsm = ${wrapWorkerEsm.toString()};
        const loadMod = (raw) => {
          const w = wrapWorkerEsm(raw);
          if (!window.__vfsWorkerModuleCache.has(w)) {
            const u = origCreateObjURL(new Blob([w], { type: "application/javascript" }));
            window.__vfsWorkerModuleCache.set(w, import(u).finally(() => URL.revokeObjectURL(u)));
          }
          return window.__vfsWorkerModuleCache.get(w);
        };
        window.__createVirtualWorker = (codeOrPromise, opts) => {
          const wName = opts?.name || "VirtualWorker";
          sendLog("WORKER", ["Spawning " + wName]);
          const ht = new EventTarget(), wt = new EventTarget(), mc1 = new MessageChannel(), mc2 = new MessageChannel();
          const wq = [], hq = []; let started = false, closed = false, wom = null, woe = null, hom = null, hoe = null;
          mc1.port2.onmessage = () => { if (!closed && started) while (wq.length && !closed) wt.dispatchEvent(new MessageEvent("message", { data: wq.shift() })); };
          mc2.port2.onmessage = () => { if (!closed) while (hq.length && !closed) ht.dispatchEvent(new MessageEvent("message", { data: hq.shift() })); };
          const close = () => { if (!closed) sendLog("WORKER", ["Terminated " + wName]); closed = true; wq.length = hq.length = 0; mc1.port1.close(); mc1.port2.close(); mc2.port1.close(); mc2.port2.close(); };
          const wSelf = new Proxy(window, {
            get(t, p) {
              if (p === "self" || p === "globalThis") return wSelf;
              if (p === "postMessage") return (d) => { if (!closed) { hq.push(d); mc2.port1.postMessage(null); } };
              if (p === "addEventListener" || p === "removeEventListener" || p === "dispatchEvent") return wt[p].bind(wt);
              if (p === "close") return close;
              if (p === "onmessage") return wom;
              if (p === "onerror") return woe;
              const v = Reflect.get(t, p); return typeof v === "function" ? v.bind(t) : v;
            },
            set(t, p, v) {
              if (p === "onmessage") { if (wom) wt.removeEventListener("message", wom); wom = v; if (typeof v === "function") wt.addEventListener("message", v); return true; }
              if (p === "onerror") { woe = v; return true; }
              t[p] = v; return true;
            }
          });
          Promise.resolve(codeOrPromise).then(loadMod).then(async (m) => {
            if (closed) return;
            if (typeof m.default === "function") await m.default(wSelf, wSelf, wSelf.postMessage, wSelf.addEventListener, wSelf.removeEventListener, close);
            if (!closed && !started) { started = true; if (wq.length) mc1.port1.postMessage(null); }
          }).catch(e => {
            sendLog("WORKER_ERR", [wName + " error: " + (e?.stack || e?.message || String(e))]);
            hoe?.(new ErrorEvent("error", { error: e, message: e?.message || String(e) }));
          });
          return {
            postMessage(d) { if (!closed) { wq.push(d); if (started) mc1.port1.postMessage(null); } },
            addEventListener: ht.addEventListener.bind(ht), removeEventListener: ht.removeEventListener.bind(ht), dispatchEvent: ht.dispatchEvent.bind(ht),
            terminate: close,
            get onmessage() { return hom; }, set onmessage(fn) { hom = fn; if (typeof fn === "function") ht.addEventListener("message", fn); },
            get onerror() { return hoe; }, set onerror(fn) { hoe = fn; if (typeof fn === "function") ht.addEventListener("error", fn); }
          };
        };
        const NW = window.Worker;
        window.Worker = function(u, o) {
          const s = String(u);
          if (window.__vfsWorkerCodeMap.has(s)) return window.__createVirtualWorker(window.__vfsWorkerCodeMap.get(s), o);
          if (window.__vfsBlobMap.has(s)) return window.__createVirtualWorker(window.__vfsBlobMap.get(s).text(), o);
          const hit = lookupVfs(s);
          if (hit?.entry) return window.__createVirtualWorker(vfsText(hit.entry), o);
          sendLog("WORKER", ["Spawning native Worker: " + s]);
          return new NW(u, o);
        };
        window.Worker.prototype = NW.prototype;
      })();<\/script>`;

      const uri = (s) => "data:text/javascript," + encodeURIComponent(s);
      const rU = uri(SHIM_R), rxU = uri(SHIM_RX), rdU = uri(SHIM_RD);
      const importMap = JSON.stringify({
        imports: { "react": rU, "react/": rU, "react/jsx-runtime": rxU, "react/jsx-dev-runtime": rxU, "react-dom": rdU, "react-dom/": rdU, "react-dom/client": rdU }
      });

      const hasOwnTailwind = isHtmlEntry && /@tailwindcss\/browser|cdn\.tailwindcss\.com/i.test(codeOrHtml);
      const reactHead = isReactProject
        ? `<script type="importmap">${importMap}<\/script>
  <script src="https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js"><\/script>\n`
        : "";
      const twHead = hasOwnTailwind
        ? ""
        : `<script src="https://unpkg.com/@tailwindcss/browser@4"><\/script>
  <style type="text/tailwindcss">@import "tailwindcss";</style>\n`;

      const head = `${reactHead}${twHead}<script>globalThis.global=globalThis;globalThis.process={env:{NODE_ENV:"development"}};<\/script>${harness}`;

      if (isHtmlEntry) {
        if (/<head(?:\s[^>]*)?>/i.test(codeOrHtml)) return codeOrHtml.replace(/<head(?:\s[^>]*)?>/i, (m) => m + head);
        return `<!DOCTYPE html><html><head>${head}</head><body>${codeOrHtml}</body></html>`;
      }

      const safeCode = JSON.stringify(codeOrHtml || "").replace(/<\/script>/gi, "<\\/script>");
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}</head>
<body class="p-4 bg-zinc-950 text-zinc-100 min-h-screen"><div id="root"></div><script type="module">
  const t0 = performance.now();
  const u = URL.createObjectURL(new Blob([${safeCode}], { type: "application/javascript" }));
  try {
    const m = await import(u);
    parent.postMessage({ type: "SANDBOX_LOG", level: "RUNTIME", messages: ["Entry module evaluated in " + (performance.now() - t0).toFixed(1) + "ms"] }, "*");
    if (${Boolean(isReactProject)}) {
      const C = m.default || m.App || m.Main, r = document.getElementById("root");
      if ((window.React?.isValidElement(C) || typeof C === "function" || (C && typeof C === "object" && "$$typeof" in C)) && r && !r.hasChildNodes()) {
        const compName = typeof C === "function" ? (C.displayName || C.name || "Component") : "Element";
        parent.postMessage({ type: "SANDBOX_LOG", level: "REACT", messages: ["Mounting <" + compName + " /> to #root (React " + (window.React?.version || "18") + ")"] }, "*");
        window.ReactDOM.createRoot(r).render(window.React.isValidElement(C) ? C : window.React.createElement(C));
      }
    }
  } catch (e) { console.error(e); } finally { URL.revokeObjectURL(u); }
<\/script></body></html>`;
    }

    async function buildStandalone(target, projectFiles) {
      const fileMap = FSUtils.toFileMap(projectFiles), isReact = FSUtils.isReactProj(fileMap), t0 = performance.now();
      const targetDir = FSUtils.getDir(target.name);
      const vfsContext = { files: projectFiles, baseDir: targetDir === "." ? "" : targetDir };

      if (FSUtils.isHtml(target.name)) {
        Logger.log(`Bundling HTML entry: ${target.name}...`, "BUNDLE");
        const doc = new DOMParser().parseFromString(FSUtils.toStr(target.content), "text/html");
        for (const l of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
          const href = l.getAttribute("href");
          const res = FSUtils.resolvePath(target.name, href), m = FSUtils.findFile(fileMap, res);
          if (m) {
            const s = doc.createElement("style");
            const cssText = FSUtils.toStr(m.content);
            s.textContent = cssText.replace(/<\/style>/gi, "<\\/style>");
            l.replaceWith(s);
            Logger.log(`Inlined stylesheet: ${href} (${(cssText.length / 1024).toFixed(1)} KB)`, "BUNDLE");
          } else if (!/^(?:https?:|data:|blob:|\/\/)/i.test(href)) {
            Logger.log(`Stylesheet not found in workspace: ${href}`, "WARN");
          }
        }
        for (const s of doc.querySelectorAll("script[src]")) {
          const src = s.getAttribute("src");
          const res = FSUtils.resolvePath(target.name, src), entry = res.startsWith("/") ? res : `/workspace/${res}`;
          const m = FSUtils.findFile(fileMap, entry);
          if (m) {
            const inl = doc.createElement("script");
            const isMod = (s.getAttribute("type") || "").toLowerCase() === "module";
            const rawSrc = FSUtils.toStr(m.content);
            const looksLikeEsmOrTs = /\.(?:tsx?|jsx|mjs)$/i.test(m.path) || /^\s*(?:import|export)\b/m.test(rawSrc);
            if (isMod) {
              inl.type = "module";
              inl.textContent = (await bundleCode(entry, fileMap)).replace(/<\/script>/gi, "<\\/script>");
            } else if (looksLikeEsmOrTs) {
              inl.textContent = (await bundleCode(entry, fileMap, { format: "iife" })).replace(/<\/script>/gi, "<\\/script>");
            } else {
              inl.textContent = rawSrc.replace(/<\/script>/gi, "<\\/script>");
            }
            s.replaceWith(inl);
            Logger.log(`${isMod ? "Bundled" : "Inlined"} script: ${src}`, "BUNDLE");
          } else if (!/^(?:https?:|data:|blob:|\/\/)/i.test(src)) {
            Logger.log(`Script not found in workspace: ${src}`, "WARN");
          }
        }

        let inlineIdx = 0;
        for (const s of doc.querySelectorAll("script:not([src])")) {
          if ((s.getAttribute("type") || "").toLowerCase() !== "module") continue;
          const rawInline = s.textContent || "";
          if (!/(?:from|import)\s*['"](?:\.\.?\/|[@~]\/)|import\.meta\.url/.test(rawInline)) continue;
          const virtName = (targetDir && targetDir !== "." ? targetDir + "/" : "") + `__inline_module_${inlineIdx++}__.js`;
          const tempFiles = {
            ...fileMap,
            [virtName]: rawInline,
            ["/" + virtName]: rawInline,
            ["/workspace/" + virtName]: rawInline
          };
          s.textContent = (await bundleCode("/workspace/" + virtName, tempFiles)).replace(/<\/script>/gi, "<\\/script>");
        }

        Logger.log(`Finished bundling HTML ${target.name} in ${(performance.now() - t0).toFixed(0)}ms`, "PERF");
        return createSandboxHtml("<!DOCTYPE html>\n" + doc.documentElement.outerHTML, true, isReact, vfsContext);
      }
      Logger.log(`Bundling TS/JS entry: ${target.name}...`, "BUNDLE");
      const js = await bundleCode(`/workspace/${target.name.replaceAll("\\", "/").replace(/^\/+/, "")}`, fileMap);
      Logger.log(`Finished bundling ${target.name} in ${(performance.now() - t0).toFixed(0)}ms`, "PERF");
      return createSandboxHtml(js, false, isReact, vfsContext);
    }

    return { bundleCode, createSandboxHtml, buildStandalone };
  })();
  //#endregion

  //#region 6: PythonExecutionRuntime
  const PythonRuntime = (() => {
    let iframe = null, pyApi = null, iframeReadyPromise = null;
    const interruptBuffer = typeof SharedArrayBuffer !== "undefined" ? new SharedArrayBuffer(1) : null;
    const interruptView = interruptBuffer ? new Uint8Array(interruptBuffer) : null;

    const PYTHON_BOOT_CODE = String.raw`
import ast, asyncio, base64, builtins, concurrent.futures as cf, gc, importlib, importlib.util, inspect, io, js, micropip, os, platform, pyodide, pyodide.code, pyodide.ffi, pyodide_js, re, shutil, sys, time, tokenize, traceback
_WORKSPACE_ROOT = "/workspace"
os.makedirs(_WORKSPACE_ROOT, exist_ok=True); os.chdir(_WORKSPACE_ROOT)
_ORIG_SLEEP = time.sleep
_ORIG_ASYNC_SLEEP = asyncio.sleep
_ORIG_CREATE_TASK = asyncio.create_task
_ORIG_ENSURE_FUTURE = asyncio.ensure_future
_ORIG_CREATE_PROXY = pyodide.ffi.create_proxy
_ORIG_CREATE_ONCE = pyodide.ffi.create_once_callable
_ORIG_MICROPIP_INSTALL = micropip.install
_BASELINE_MODULES = set(sys.modules.keys())
_BOOT_TIME = time.perf_counter()
_stop_requested = False
_in_user_code = False
_run_gen = 0
_tasks = set()
_handles = set()
_proxies = []
_current_main_task = None
PKG = {
    "PIL": "pillow",
    "cv2": "opencv-python",
    "sklearn": "scikit-learn",
    "skimage": "scikit-image",
    "skfuzzy": "scikit-fuzzy",
    "bs4": "beautifulsoup4",
    "yaml": "pyyaml",
    "pygame": "pygame-ce",
    "turtle": "basthon-turtle",
    "attr": "attrs",
    "dateutil": "python-dateutil",
    "dotenv": "python-dotenv",
    "jwt": "PyJWT",
    "serial": "pyserial",
    "websocket": "websocket-client",
    "Crypto": "pycryptodome",
    "OpenGL": "PyOpenGL",
    "docx": "python-docx",
    "pptx": "python-pptx",
    "fitz": "PyMuPDF",
}

def _is_mod_available(mod_name):
    root = (mod_name or "").split(".")[0]
    if not root:
        return False
    if root in sys.modules or root in sys.builtin_module_names or root in getattr(sys, "stdlib_module_names", ()):
        return True
    try:
        return importlib.util.find_spec(root) is not None
    except (ImportError, ValueError, AttributeError):
        return False

def _is_local_mod(mod_name, entry_dir=_WORKSPACE_ROOT):
    root = (mod_name or "").split(".")[0]
    if not root:
        return False
    for base in (entry_dir, _WORKSPACE_ROOT):
        if os.path.isfile(os.path.join(base, f"{root}.py")) or os.path.isdir(os.path.join(base, root)):
            return True
    return False

async def _patched_micropip_install(requirements, *args, **kwargs):
    single = isinstance(requirements, str)
    reqs = [requirements] if single else list(requirements)
    norm_reqs = []
    for r in reqs:
        if isinstance(r, str) and not any(c in r for c in ("/", "\\", ":", "=", "<", ">", "~", "!", "@", "[")) and not r.endswith(".whl"):
            root = r.split(".")[0]
            if _is_mod_available(root):
                continue
            mapped = PKG.get(root, PKG.get(r, root))
            if mapped not in norm_reqs:
                norm_reqs.append(mapped)
        else:
            if r not in norm_reqs:
                norm_reqs.append(r)
    if not norm_reqs:
        return None
    res = await _ORIG_MICROPIP_INSTALL(norm_reqs[0] if single and len(norm_reqs) == 1 else norm_reqs, *args, **kwargs)
    importlib.invalidate_caches()
    _apply_compat_shims()
    return res

micropip.install = _patched_micropip_install

def _apply_compat_shims():
    # 1. NumPy 2.0 backwards-compatibility aliases
    if _is_mod_available("numpy"):
        try:
            import numpy as np
            for alias, target in (
                ("float", float),
                ("int", int),
                ("bool", bool),
                ("object", object),
                ("str", str),
                ("unicode", str),
                ("complex", complex),
                ("NaN", np.nan),
                ("Inf", np.inf),
                ("infty", np.inf),
                ("alltrue", np.all),
                ("sometrue", np.any),
                ("product", np.prod),
                ("cumproduct", np.cumprod),
            ):
                if not hasattr(np, alias):
                    setattr(np, alias, target)
            if not hasattr(np, "trapz") and hasattr(np, "trapezoid"):
                np.trapz = np.trapezoid
            if not hasattr(np, "in1d") and hasattr(np, "isin"):
                np.in1d = np.isin
            if not hasattr(np, "row_stack") and hasattr(np, "vstack"):
                np.row_stack = np.vstack
        except Exception:
            pass

    # 2. filterpy.kalman compatibility (IMMFilter alias & NumPy 2.0 / SciPy vector shape fixes)
    if _is_mod_available("filterpy"):
        try:
            import numpy as np
            import filterpy.stats
            import filterpy.kalman
            from filterpy.kalman import IMMEstimator, KalmanFilter

            if not hasattr(filterpy.kalman, "IMMFilter"):
                filterpy.kalman.IMMFilter = IMMEstimator
            if hasattr(filterpy.kalman, "IMM") and not hasattr(filterpy.kalman.IMM, "IMMFilter"):
                filterpy.kalman.IMM.IMMFilter = IMMEstimator
            if not hasattr(filterpy.kalman, "MMAEFilter") and hasattr(filterpy.kalman, "MMAEFilterBank"):
                filterpy.kalman.MMAEFilter = filterpy.kalman.MMAEFilterBank
            if hasattr(filterpy.kalman, "__all__") and isinstance(filterpy.kalman.__all__, list):
                for sym in ("IMMFilter", "MMAEFilter"):
                    if sym not in filterpy.kalman.__all__:
                        filterpy.kalman.__all__.append(sym)

            if not getattr(filterpy.stats, "_runner_patched", False):
                filterpy.stats._runner_patched = True
                _orig_logpdf = filterpy.stats.logpdf
                def _safe_logpdf(x, mean=None, cov=1, allow_singular=True):
                    x_arr = np.asarray(x, dtype=float).ravel()
                    m_arr = np.asarray(mean, dtype=float).ravel() if mean is not None else np.zeros_like(x_arr)
                    c_arr = np.asarray(cov, dtype=float)
                    if c_arr.ndim == 2:
                        c_arr = 0.5 * (c_arr + c_arr.T) + np.eye(c_arr.shape[0]) * 1e-9
                    try:
                        val = _orig_logpdf(x_arr, m_arr, c_arr, allow_singular=allow_singular)
                    except Exception:
                        diff = x_arr - m_arr
                        val = -0.5 * float(np.dot(diff, diff))
                    return float(np.asarray(val).flat[0])
                filterpy.stats.logpdf = _safe_logpdf
                if hasattr(filterpy.kalman, "kalman_filter"):
                    filterpy.kalman.kalman_filter.logpdf = _safe_logpdf

            if not getattr(IMMEstimator, "_runner_patched", False):
                IMMEstimator._runner_patched = True
                def _imm_init(self, filters, mu, M):
                    if len(filters) < 1:
                        raise ValueError("filters must contain at least one filter")
                    self.filters = list(filters)
                    self.N = len(self.filters)
                    mu_arr = np.asarray(mu, dtype=float).ravel()
                    mu_sum = float(np.sum(mu_arr))
                    self.mu = mu_arr / mu_sum if mu_sum > 0 else np.full(self.N, 1.0 / self.N)
                    self.M = np.asarray(M, dtype=float)
                    self.x = np.zeros_like(self.filters[0].x, dtype=float)
                    self.P = np.zeros_like(self.filters[0].P, dtype=float)
                    self.likelihood = np.zeros(self.N, dtype=float)
                    self.omega = np.zeros((self.N, self.N), dtype=float)
                    self._compute_mixing_probabilities()
                    self._compute_state_estimate()
                    self.x_prior = self.x.copy()
                    self.P_prior = self.P.copy()
                    self.x_post = self.x.copy()
                    self.P_post = self.P.copy()

                def _imm_mixing(self):
                    self.cbar = np.maximum(np.dot(self.mu, self.M), 1e-300)
                    for i in range(self.N):
                        for j in range(self.N):
                            self.omega[i, j] = (self.M[i, j] * self.mu[i]) / self.cbar[j]
                    col_sums = np.sum(self.omega, axis=0, keepdims=True)
                    col_sums = np.where(col_sums > 0, col_sums, 1.0)
                    self.omega /= col_sums

                def _imm_state(self):
                    self.x.fill(0.0)
                    for f, mu_i in zip(self.filters, self.mu):
                        self.x += np.asarray(f.x, dtype=float).reshape(self.x.shape) * float(mu_i)
                    self.P.fill(0.0)
                    for f, mu_i in zip(self.filters, self.mu):
                        y = (np.asarray(f.x, dtype=float).reshape(self.x.shape) - self.x).ravel()
                        self.P += float(mu_i) * (np.outer(y, y) + f.P)

                def _imm_update(self, z, *args, **kwargs):
                    for i, f in enumerate(self.filters):
                        f.update(z, *args, **kwargs)
                        lk = getattr(f, "likelihood", None)
                        if lk is None:
                            try:
                                lk = np.exp(filterpy.stats.logpdf(getattr(f, "y", 0.0), cov=getattr(f, "S", 1.0)))
                            except Exception:
                                lk = 1.0
                        val = float(np.asarray(lk).flat[0])
                        self.likelihood[i] = val if np.isfinite(val) and val > 1e-300 else 1e-300
                    self.mu = self.cbar * self.likelihood
                    total = float(np.sum(self.mu))
                    if not np.isfinite(total) or total <= 0:
                        self.mu = np.full(self.N, 1.0 / self.N)
                    else:
                        self.mu /= total
                    self._compute_mixing_probabilities()
                    self._compute_state_estimate()
                    self.x_post = self.x.copy()
                    self.P_post = self.P.copy()

                IMMEstimator.__init__ = _imm_init
                IMMEstimator._compute_mixing_probabilities = _imm_mixing
                IMMEstimator._compute_state_estimate = _imm_state
                IMMEstimator.update = _imm_update

            if hasattr(filterpy.kalman, "EnsembleKalmanFilter"):
                EnKF = filterpy.kalman.EnsembleKalmanFilter
                if not getattr(EnKF, "_runner_patched", False):
                    EnKF._runner_patched = True
                    _orig_enkf_init = EnKF.__init__
                    def _enkf_init(self, x, P, dim_z, dt, N, hx, fx):
                        _orig_enkf_init(self, np.asarray(x, dtype=float).ravel(), P, dim_z, dt, N, hx, fx)
                    EnKF.__init__ = _enkf_init
        except Exception:
            pass

    # 3. py_trees composite default arguments (memory=False, policy=SuccessOnAll)
    if _is_mod_available("py_trees"):
        try:
            import py_trees
            import py_trees.composites as _ptc
            import py_trees.common as _pt_common
            for _cls_name in ("Selector", "Sequence"):
                _cls = getattr(_ptc, _cls_name, None)
                if _cls and not getattr(_cls, "_runner_patched", False):
                    _cls._runner_patched = True
                    _orig_init = _cls.__init__
                    def _make_init(orig):
                        def _patched_init(self, name="Composite", memory=False, children=None, *a, **kw):
                            if isinstance(memory, (list, tuple)) and children is None:
                                children, memory = list(memory), False
                            orig(self, name=name, memory=bool(memory), children=children, *a, **kw)
                        return _patched_init
                    _cls.__init__ = _make_init(_orig_init)
            _par_cls = getattr(_ptc, "Parallel", None)
            if _par_cls and not getattr(_par_cls, "_runner_patched", False):
                _par_cls._runner_patched = True
                _orig_par_init = _par_cls.__init__
                def _patched_par_init(self, name="Parallel", policy=None, children=None, *a, **kw):
                    if isinstance(policy, (list, tuple)) and children is None:
                        children, policy = list(policy), None
                    if policy is None:
                        policy = _pt_common.ParallelPolicy.SuccessOnAll()
                    _orig_par_init(self, name=name, policy=policy, children=children, *a, **kw)
                _par_cls.__init__ = _patched_par_init
        except Exception:
            pass

    # 4. esper 2.x / 3.x World backwards compatibility
    if _is_mod_available("esper"):
        try:
            import esper
            if not hasattr(esper, "World"):
                class _EsperWorld:
                    _counter = 0
                    def __init__(self, *args, **kwargs):
                        _EsperWorld._counter += 1
                        self._name = "default" if _EsperWorld._counter == 1 else f"world_{_EsperWorld._counter}"
                    def _activate(self):
                        if getattr(esper, "current_world", None) != self._name and hasattr(esper, "switch_world"):
                            esper.switch_world(self._name)
                    def __getattr__(self, attr):
                        fn = getattr(esper, attr)
                        if callable(fn):
                            def _wrapped(*a, **kw):
                                self._activate()
                                return fn(*a, **kw)
                            return _wrapped
                        return fn
                esper.World = _EsperWorld
        except Exception:
            pass

def _boot_banner():
    py_ver = sys.version.replace("\n", " ")
    arch = f"{platform.system()} {platform.machine()} ({sys.platform})"
    mp_ver = getattr(micropip, "__version__", "builtin")
    pyodide_ver = getattr(pyodide, "__version__", "314.0.7")
    print(f"[CPYTHON] Python {py_ver}")
    print(f"[CPYTHON] Target: {arch} | Pyodide: v{pyodide_ver} | micropip: v{mp_ver}")
    print(f"[CPYTHON] Baseline stdlib modules: {len(_BASELINE_MODULES)} | Recursion limit: {sys.getrecursionlimit()} | GC: {'enabled' if gc.isenabled() else 'disabled'}")

_boot_banner()

def _on_task_done(t):
    _tasks.discard(t)
    if not _stop_requested and not t.cancelled():
        exc = t.exception()
        if exc is not None:
            tb = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
            sys.stderr.write(f"[AsyncTask Error] Unhandled exception in background task:\n{tb}\n")

def _track_task(t):
    if _in_user_code and isinstance(t, asyncio.Future):
        _tasks.add(t)
        t.add_done_callback(_on_task_done)
    return t

async def _patched_async_sleep(delay, result=None):
    if _in_user_code and _stop_requested:
        raise asyncio.CancelledError("Execution stopped")
    res = await _ORIG_ASYNC_SLEEP(delay, result)
    if _in_user_code and _stop_requested:
        raise asyncio.CancelledError("Execution stopped")
    return res

def _patched_create_task(coro, **kwargs):
    if _in_user_code and _stop_requested:
        try: coro.close()
        except: pass
        raise asyncio.CancelledError("Execution stopped")
    return _track_task(_ORIG_CREATE_TASK(coro, **kwargs))

def _patched_ensure_future(coro_or_future, *, loop=None):
    if _in_user_code and _stop_requested and asyncio.iscoroutine(coro_or_future):
        try: coro_or_future.close()
        except: pass
        raise asyncio.CancelledError("Execution stopped")
    return _track_task(_ORIG_ENSURE_FUTURE(coro_or_future, loop=loop))

asyncio.sleep = _patched_async_sleep
asyncio.create_task = _patched_create_task
asyncio.ensure_future = _patched_ensure_future

try:
    _loop = asyncio.get_event_loop()
    _orig_loop_ct = _loop.create_task
    _orig_call_later = _loop.call_later
    _orig_call_soon = _loop.call_soon
    _orig_call_at = _loop.call_at

    def _loop_create_task(coro, **kw):
        if _in_user_code and _stop_requested:
            try: coro.close()
            except: pass
            raise asyncio.CancelledError("Execution stopped")
        return _track_task(_orig_loop_ct(coro, **kw))

    def _track_handle(h):
        if _in_user_code and h is not None:
            _handles.add(h)
        return h

    _loop.create_task = _loop_create_task
    _loop.call_later = lambda d, cb, *a, **k: _track_handle(_orig_call_later(d, cb, *a, **k))
    _loop.call_soon = lambda cb, *a, **k: _track_handle(_orig_call_soon(cb, *a, **k))
    _loop.call_at = lambda w, cb, *a, **k: _track_handle(_orig_call_at(w, cb, *a, **k))
except Exception:
    pass

def _patched_create_proxy(obj, *args, **kwargs):
    if _in_user_code and callable(obj):
        gen = _run_gen
        def _wrapped(*a, **kw):
            if _stop_requested or gen != _run_gen:
                return None
            return obj(*a, **kw)
        p = _ORIG_CREATE_PROXY(_wrapped, *args, **kwargs)
        _proxies.append(p)
        return p
    return _ORIG_CREATE_PROXY(obj, *args, **kwargs)

def _patched_create_once(obj, *args, **kwargs):
    if _in_user_code and callable(obj):
        gen = _run_gen
        def _wrapped(*a, **kw):
            if _stop_requested or gen != _run_gen:
                return None
            return obj(*a, **kw)
        return _ORIG_CREATE_ONCE(_wrapped, *args, **kwargs)
    return _ORIG_CREATE_ONCE(obj, *args, **kwargs)

pyodide.ffi.create_proxy = _patched_create_proxy
pyodide.ffi.create_once_callable = _patched_create_once

def _patch_pygame():
    if "pygame" not in sys.modules:
        return
    try:
        import pygame
        if getattr(pygame, "_runner_patched", False):
            return
        pygame._runner_patched = True
        _overlay_cleared = False

        def _clear_boot_overlay():
            nonlocal _overlay_cleared
            if not _overlay_cleared:
                _overlay_cleared = True
                try:
                    el = js.document.getElementById("o")
                    if el is not None:
                        el.textContent = ""
                except Exception:
                    pass

        def _guard(fn, clear_ov=False):
            def _w(*a, **k):
                if _stop_requested:
                    _stop_pygame_audio()
                    raise KeyboardInterrupt("Execution stopped")
                if clear_ov:
                    _clear_boot_overlay()
                return fn(*a, **k)
            return _w

        if hasattr(pygame, "display"):
            if hasattr(pygame.display, "set_mode"):
                pygame.display.set_mode = _guard(pygame.display.set_mode, True)
            pygame.display.flip = _guard(pygame.display.flip, True)
            pygame.display.update = _guard(pygame.display.update, True)
        if hasattr(pygame, "event"):
            pygame.event.get = _guard(pygame.event.get)
            pygame.event.poll = _guard(pygame.event.poll)
        if hasattr(pygame, "time"):
            pygame.time.wait = _guard(pygame.time.wait)
            pygame.time.delay = _guard(pygame.time.delay)
    except Exception:
        pass

def _stop_pygame_audio():
    if "pygame" in sys.modules:
        try:
            import pygame
            if getattr(pygame, "mixer", None) and pygame.mixer.get_init():
                try: pygame.mixer.stop()
                except: pass
                try: pygame.mixer.music.stop()
                except: pass
                try: pygame.mixer.quit()
                except: pass
            try: pygame.quit()
            except: pass
        except Exception:
            pass

def _request_stop():
    global _stop_requested, _in_user_code, _current_main_task, _run_gen
    _stop_requested = True
    _in_user_code = False
    _run_gen += 1
    _stop_pygame_audio()
    if _current_main_task and not _current_main_task.done():
        try: _current_main_task.cancel()
        except: pass
    for t in list(_tasks):
        if not t.done():
            try: t.cancel()
            except: pass
    _tasks.clear()
    for h in list(_handles):
        try: h.cancel()
        except: pass
    _handles.clear()
    for p in _proxies:
        try: p.destroy()
        except: pass
    _proxies.clear()

def _prepare_run():
    global _stop_requested, _in_user_code, _run_gen
    _request_stop()
    _stop_requested = False
    _in_user_code = False
    _run_gen += 1

def _reset_workspace():
    global _stop_requested, _in_user_code
    _request_stop()
    os.chdir("/")
    if os.path.exists(_WORKSPACE_ROOT): shutil.rmtree(_WORKSPACE_ROOT, ignore_errors=True)
    os.makedirs(_WORKSPACE_ROOT, exist_ok=True); os.chdir(_WORKSPACE_ROOT)
    _stop_requested = False
    _in_user_code = False

async def _run_entry(entry_rel):
    global _stop_requested, _in_user_code, _current_main_task
    _stop_requested = False
    _in_user_code = False
    _current_main_task = asyncio.current_task()

    evicted = 0
    for m in list(sys.modules.keys()):
        if m not in _BASELINE_MODULES:
            mod = sys.modules.get(m)
            f = getattr(mod, "__file__", "") or ""
            paths = getattr(mod, "__path__", None) or ()
            in_ws = f.startswith(_WORKSPACE_ROOT) or f.startswith("<") or any(str(p).startswith(_WORKSPACE_ROOT) for p in paths)
            if in_ws:
                sys.modules.pop(m, None)
                evicted += 1
    if evicted:
        print(f"[CACHE] Reloaded {evicted} workspace module(s)")

    abs_entry = os.path.normpath(os.path.join(_WORKSPACE_ROOT, entry_rel))
    entry_dir = os.path.dirname(abs_entry)
    os.chdir(entry_dir); sys.path[:] = [entry_dir, _WORKSPACE_ROOT] + [p for p in sys.path if p not in (entry_dir, _WORKSPACE_ROOT)]
    with tokenize.open(abs_entry) as fp: code = fp.read()

    line_count = len(code.splitlines())
    byte_count = len(code.encode("utf-8"))
    print(f"[ENTRY] Target: {abs_entry} ({line_count} lines, {byte_count} bytes)")

    all_found = set(pyodide.code.find_imports(code))
    runtime_hook_paths = []
    for _root, _dirs, _files in os.walk(_WORKSPACE_ROOT):
        _dirs[:] = [d for d in _dirs if d != "__pycache__" and not d.startswith(".")]
        for _fn in _files:
            if _fn.endswith(".py"):
                _fp = os.path.normpath(os.path.join(_root, _fn))
                if _fp == abs_entry:
                    continue
                _rel_ws = os.path.relpath(_fp, _WORKSPACE_ROOT).replace("\\", "/")
                if _rel_ws in ("runtime/pyodide_hooks.py", "pyodide_hooks.py"):
                    runtime_hook_paths.append(_fp)
                    continue
                try:
                    with tokenize.open(_fp) as _sfp:
                        all_found.update(pyodide.code.find_imports(_sfp.read()))
                except Exception:
                    pass
    if any(p.split(".")[0] == "runtime" for p in all_found):
        for _fp in runtime_hook_paths:
            try:
                with tokenize.open(_fp) as _sfp:
                    all_found.update(pyodide.code.find_imports(_sfp.read()))
            except Exception:
                pass
    found = sorted(all_found)
    root_imports = sorted({p.split(".")[0] for p in found if p})
    local_mods = [r for r in root_imports if _is_local_mod(r, entry_dir)]
    preloaded = [r for r in root_imports if r not in local_mods and _is_mod_available(r)]
    missing = [r for r in root_imports if r not in local_mods and not _is_mod_available(r)]

    print(f"[AST] Imports detected ({len(found)}): {', '.join(found) if found else 'none'}")
    if preloaded:
        print(f"[DEPS] Stdlib / cached ({len(preloaded)}): {', '.join(preloaded)}")
    if local_mods:
        print(f"[DEPS] Local workspace modules ({len(local_mods)}): {', '.join(local_mods)}")

    if missing and not _stop_requested:
        print(f"[DEPS] Resolving external packages ({len(missing)}): {', '.join(missing)}...")
        try:
            await pyodide_js.loadPackagesFromImports("\n".join(f"import {m}" for m in missing))
            importlib.invalidate_caches()
        except Exception as e:
            print(f"[DEPS] Pyodide package loader note: {e}")

    still_missing = [p for p in missing if not _is_mod_available(p)]
    for p in still_missing:
        if _stop_requested: break
        pkg_name = PKG.get(p, p)
        try:
            t_mp = time.perf_counter()
            print(f"[DEPS] Fetching wheel '{pkg_name}' via micropip...")
            await _ORIG_MICROPIP_INSTALL(pkg_name)
            importlib.invalidate_caches()
            print(f"[DEPS] Installed '{pkg_name}' in {(time.perf_counter() - t_mp)*1000:.0f}ms")
        except Exception as e:
            sys.stderr.write(f"[DEPS] Failed to install '{pkg_name}': {e}\n")

    if _stop_requested:
        return None

    _apply_compat_shims()
    _BASELINE_MODULES.update(sys.modules.keys())
    if "pygame" in root_imports and _is_mod_available("pygame"):
        try:
            import pygame
        except Exception:
            pass
    _patch_pygame()

    def _ysleep(s=0):
        if _stop_requested: raise KeyboardInterrupt("Interrupted")
        try:
            if pyodide.ffi.can_run_sync():
                pyodide.ffi.run_sync(_ORIG_ASYNC_SLEEP(s))
            else:
                _ORIG_SLEEP(s)
        except BaseException:
            if _stop_requested: raise KeyboardInterrupt("Interrupted")
            raise
        if _stop_requested: raise KeyboardInterrupt("Interrupted")
    time.sleep = _ysleep

    canvas_el = js.document.getElementById("canvas")
    builtins.canvas = canvas_el
    builtins.input = lambda p="": (js.prompt(str(p)) or "")

    globs = {
        "__name__": "__main__",
        "__file__": abs_entry,
        "__doc__": None,
        "canvas": canvas_el,
        "builtins": builtins
    }
    print(f"[EXEC] Launching __main__ ({entry_rel}) | Uptime: {(time.perf_counter() - _BOOT_TIME):.2f}s")
    print("─" * 62)
    _in_user_code = True
    try:
        res = await pyodide.code.eval_code_async(code, globals=globs, filename=abs_entry)
        _patch_pygame()
        while _tasks and not _stop_requested:
            pending = [t for t in list(_tasks) if not t.done() and t is not _current_main_task]
            if not pending: break
            await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
        return res
    except (asyncio.CancelledError, KeyboardInterrupt, SystemExit):
        if not _stop_requested:
            sys.stderr.write(traceback.format_exc())
            raise
    except Exception:
        sys.stderr.write(traceback.format_exc())
        raise
    finally:
        if _current_main_task is asyncio.current_task():
            _current_main_task = None
`;

    const IFRAME_HTML = `<!DOCTYPE html><html><head>
<script src="https://unpkg.com/@tailwindcss/browser@4"><\/script>
<style type="text/tailwindcss">@import "tailwindcss";</style>
<style>*{margin:0;box-sizing:border-box}body{background:#000;color:#fff;overflow:hidden;width:100vw;height:100vh}#canvas{position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;outline:0}#o{position:fixed;inset:0;padding:12px;font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;overflow:auto;pointer-events:none;text-shadow:0 1px 3px rgba(0,0,0,0.95);color:#e4e4e7;white-space:pre-wrap}#st{position:fixed;top:10px;right:12px;z-index:10;padding:4px 10px;border-radius:6px;background:rgba(24,24,27,0.8);border:1px solid #27272a;font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;color:#d4d4d8;pointer-events:none;backdrop-filter:blur(4px);display:none}</style>
</head><body><canvas id="canvas" width="960" height="600" tabindex="-1"></canvas><pre id="o"></pre><div id="st"></div>
<script type="module">
import * as Comlink from "https://cdn.jsdelivr.net/npm/comlink@4.4.2/+esm";
const canvas=document.getElementById("canvas"), o=document.getElementById("o"), st=document.getElementById("st"), W="/workspace";
window.canvas = canvas;
window.c = canvas;
const baseHeadNodes = new Set([...document.head.children]);
let py=null, pyP=null, bootCode="", intBuf=null, onLog=null, onErr=null;
let stopped=false, tracking=false, currentEpoch=0, isColdBoot=false, bootT0=performance.now();

try { localStorage.getItem("__t"); } catch {
  const ms = () => { let s = {}; return { getItem: k => Object.hasOwn(s, k) ? s[k] : null, setItem: (k, v) => { s[k] = String(v); }, removeItem: k => { delete s[k]; }, clear: () => { s = {}; }, key: i => Object.keys(s)[i] ?? null, get length() { return Object.keys(s).length; } }; };
  try { Object.defineProperty(window, "localStorage", { value: ms(), configurable: true }); Object.defineProperty(window, "sessionStorage", { value: ms(), configurable: true }); } catch {}
}

const VFS_ORIGIN = "https://vfs.local", VFS_BASE = "https://vfs.local/";
const vfsMap = new Map(), vfsBlobCache = new Map();
const MIME_MAP = ${JSON.stringify(FSUtils.ALL_MIME)};
const getMimeForPath = (p) => MIME_MAP[(p.split(".").pop() || "").toLowerCase()] || "application/octet-stream";

const OrigURL = window.URL;
const origCreateObjURL = OrigURL.createObjectURL.bind(OrigURL);
const origRevokeObjURL = OrigURL.revokeObjectURL.bind(OrigURL);
class PatchedURL extends OrigURL {
  constructor(url, base) {
    if (base !== undefined) {
      const b = typeof base === "string" ? base : String(base?.href ?? base);
      if (b.startsWith("about:")) base = VFS_BASE;
    }
    super(url, base);
  }
}
PatchedURL.createObjectURL = origCreateObjURL;
PatchedURL.revokeObjectURL = origRevokeObjURL;
window.URL = PatchedURL;

const isRelLike = (s) => typeof s === "string" && s.length > 0 && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s);
const lookupVfs = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let parsed = null;
  try {
    if (isRelLike(rawUrl)) parsed = new OrigURL(rawUrl, VFS_BASE);
    else if (rawUrl.startsWith(VFS_ORIGIN)) parsed = new OrigURL(rawUrl);
  } catch { return null; }
  if (!parsed || parsed.origin !== VFS_ORIGIN) return null;
  let p = decodeURIComponent(parsed.pathname).replace(/^\/+/, "");
  if (p.startsWith("workspace/")) p = p.slice("workspace/".length);
  if (vfsMap.has(p)) return { key: p, item: vfsMap.get(p), url: parsed.href };
  return { key: p, item: null, url: parsed.href };
};

const getVfsBlobUrl = (rawUrl) => {
  const hit = lookupVfs(rawUrl);
  if (!hit?.item) return null;
  if (!vfsBlobCache.has(hit.key)) {
    vfsBlobCache.set(hit.key, origCreateObjURL(new Blob([hit.item.bytes], { type: hit.item.mime })));
  }
  return vfsBlobCache.get(hit.key);
};

const origFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const rawUrl = typeof input === "string" ? input : (input instanceof URL ? input.href : (input?.url || String(input)));
  const hit = lookupVfs(rawUrl);
  if (hit) {
    if (hit.item) {
      const res = new Response(hit.item.bytes, { status: 200, statusText: "OK", headers: { "Content-Type": hit.item.mime } });
      try { Object.defineProperty(res, "url", { value: hit.url }); } catch {}
      return res;
    }
    return new Response("Not Found", { status: 404, statusText: "Not Found" });
  }
  return origFetch(input, init);
};

const origXHROpen = XMLHttpRequest.prototype.open;
const origXHRSend = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open = function(method, url, asyncFlag = true, ...rest) {
  const hit = lookupVfs(String(url || ""));
  if (hit) { this.__vfsHit = hit; this.__vfsAsync = asyncFlag !== false; return; }
  this.__vfsHit = null;
  return origXHROpen.call(this, method, url, asyncFlag, ...rest);
};
XMLHttpRequest.prototype.send = function(...args) {
  if (this.__vfsHit) {
    const xhr = this, hit = this.__vfsHit;
    const done = () => {
      const ok = Boolean(hit.item), rt = xhr.responseType || "";
      let val = null, txt = "";
      if (ok) {
        if (rt === "arraybuffer") val = hit.item.bytes.buffer.slice(0);
        else if (rt === "blob") val = new Blob([hit.item.bytes], { type: hit.item.mime });
        else if (rt === "json") { try { val = JSON.parse(new TextDecoder().decode(hit.item.bytes)); } catch {} }
        else { txt = new TextDecoder().decode(hit.item.bytes); val = txt; }
      }
      for (const [k, v] of [["readyState", 4], ["status", ok ? 200 : 404], ["statusText", ok ? "OK" : "Not Found"], ["responseURL", hit.url], ["response", val], ["responseText", txt]]) {
        try { Object.defineProperty(xhr, k, { configurable: true, get: () => v }); } catch {}
      }
      xhr.dispatchEvent(new Event("readystatechange"));
      xhr.dispatchEvent(new ProgressEvent("load"));
      xhr.dispatchEvent(new ProgressEvent("loadend"));
    };
    if (this.__vfsAsync === false) done();
    else queueMicrotask(done);
    return;
  }
  return origXHRSend.apply(this, args);
};

const origSetAttr = Element.prototype.setAttribute;
Element.prototype.setAttribute = function(name, value) {
  if ((name === "href" || name === "src") && typeof value === "string") {
    const tag = this.tagName;
    if (tag === "LINK" || tag === "SCRIPT" || tag === "IMG" || tag === "AUDIO" || tag === "VIDEO" || tag === "SOURCE") {
      const bu = getVfsBlobUrl(value);
      if (bu) value = bu;
    }
  }
  return origSetAttr.call(this, name, value);
};

for (const [Proto, prop] of [
  [window.HTMLLinkElement?.prototype, "href"],
  [window.HTMLScriptElement?.prototype, "src"],
  [window.HTMLImageElement?.prototype, "src"],
  [window.HTMLMediaElement?.prototype, "src"],
  [window.HTMLSourceElement?.prototype, "src"]
]) {
  if (!Proto) continue;
  const desc = Object.getOwnPropertyDescriptor(Proto, prop);
  if (desc?.configurable && desc.set && desc.get) {
    try {
      Object.defineProperty(Proto, prop, {
        configurable: true, enumerable: desc.enumerable, get: desc.get,
        set(val) {
          if (typeof val === "string") { const bu = getVfsBlobUrl(val); if (bu) val = bu; }
          return desc.set.call(this, val);
        }
      });
    } catch {}
  }
}

const sendHostLog = (level, msg) => {
  try { parent.postMessage({ type: "SANDBOX_LOG", level, messages: [String(msg)] }, "*"); } catch {}
};

const log = (t, err=false) => {
  o.append(t + "\\n");
  o.scrollTop = o.scrollHeight;
  (err && onErr ? onErr : onLog)?.(t);
};

const bootStep = (tag, msg) => {
  const dt = "+" + (performance.now() - bootT0).toFixed(0).padStart(4, " ") + "ms";
  const line = "[" + dt + "] [" + tag + "] " + msg;
  o.append(line + "\\n");
  o.scrollTop = o.scrollHeight;
  sendHostLog("PY_BOOT", "[" + tag + "] " + msg);
};

for (const l of ["log", "info", "warn", "error", "debug"]) {
  const orig = console[l];
  console[l] = (...a) => {
    if (tracking) sendHostLog("PY_" + l.toUpperCase(), a.map(v => typeof v === "object" ? JSON.stringify(v) : String(v)).join(" "));
    orig?.apply(console, a);
  };
}

window.addEventListener("error", (e) => {
  if (!tracking) return;
  const loc = e.filename ? " (" + e.filename.split("/").pop() + ":" + e.lineno + ")" : "";
  sendHostLog("PY_DOM_ERR", (e.message || String(e)) + loc);
}, true);

window.addEventListener("unhandledrejection", (e) => {
  if (!tracking) return;
  const r = e.reason;
  sendHostLog("PY_PROMISE_ERR", r?.stack || r?.message || String(r));
});

const origST = window.setTimeout.bind(window), origCT = window.clearTimeout.bind(window);
const origSI = window.setInterval.bind(window), origCI = window.clearInterval.bind(window);
const origRAF = window.requestAnimationFrame.bind(window), origCAF = window.cancelAnimationFrame.bind(window);
const origAddEL = EventTarget.prototype.addEventListener, origRemEL = EventTarget.prototype.removeEventListener;
const intervals = new Set(), rafs = new Set(), timeouts = new Set(), listeners = [];
const audioContexts = new Set(), audioNodes = new Set(), sourceNodes = new Set(), mediaElements = new Set();

const OrigAudioContext = window.AudioContext || window.webkitAudioContext;
if (OrigAudioContext) {
  const PatchedAC = function(...args) {
    const ctx = new OrigAudioContext(...args);
    audioContexts.add(ctx);
    sendHostLog("AUDIO", "Python WebAudio context created (" + ctx.sampleRate + "Hz, state: " + ctx.state + ")");
    ctx.addEventListener("statechange", () => sendHostLog("AUDIO", "Python WebAudio state -> " + ctx.state));
    return ctx;
  };
  PatchedAC.prototype = OrigAudioContext.prototype;
  try { Object.setPrototypeOf(PatchedAC, OrigAudioContext); } catch {}
  window.AudioContext = window.webkitAudioContext = PatchedAC;
}

if (typeof AudioNode !== "undefined" && AudioNode.prototype.connect) {
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function(...args) {
    if (stopped && tracking) return args[0];
    audioNodes.add(this);
    if (this.context) audioContexts.add(this.context);
    return origConnect.apply(this, args);
  };
}

for (const NodeCls of [window.AudioScheduledSourceNode, window.OscillatorNode, window.AudioBufferSourceNode]) {
  if (NodeCls?.prototype?.start && !NodeCls.prototype.__patchedStart) {
    const origStart = NodeCls.prototype.start;
    NodeCls.prototype.__patchedStart = true;
    NodeCls.prototype.start = function(...args) {
      if (stopped && tracking) return;
      sourceNodes.add(this);
      if (this.context) audioContexts.add(this.context);
      return origStart.apply(this, args);
    };
  }
}

const OrigAudio = window.Audio;
if (OrigAudio) {
  const PatchedAudio = function(...args) {
    const a = new OrigAudio(...args);
    mediaElements.add(a);
    return a;
  };
  PatchedAudio.prototype = OrigAudio.prototype;
  window.Audio = PatchedAudio;
}

if (typeof HTMLMediaElement !== "undefined" && HTMLMediaElement.prototype.play) {
  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function(...args) {
    if (stopped && tracking) return Promise.resolve();
    mediaElements.add(this);
    return origPlay.apply(this, args);
  };
}

const origCreateElement = document.createElement.bind(document);
document.createElement = function(tag, opts) {
  const el = origCreateElement(tag, opts);
  const t = String(tag).toLowerCase();
  if (t === "audio" || t === "video") mediaElements.add(el);
  return el;
};

window.setInterval = (fn, ms, ...args) => {
  if (stopped && tracking) return 0;
  const ep = currentEpoch, tr = tracking;
  const id = origSI((...a) => {
    if (tr && (stopped || ep !== currentEpoch)) return origCI(id);
    fn(...a);
  }, ms, ...args);
  if (tr) intervals.add(id);
  return id;
};
window.clearInterval = (id) => { intervals.delete(id); return origCI(id); };

window.requestAnimationFrame = (fn) => {
  if (stopped && tracking) return 0;
  const ep = currentEpoch, tr = tracking;
  const id = origRAF((ts) => {
    rafs.delete(id);
    if (tr && (stopped || ep !== currentEpoch)) return;
    fn(ts);
  });
  if (tr) rafs.add(id);
  return id;
};
window.cancelAnimationFrame = (id) => { rafs.delete(id); return origCAF(id); };

window.setTimeout = (fn, ms, ...args) => {
  if (stopped && tracking) return 0;
  const ep = currentEpoch, tr = tracking;
  const id = origST((...a) => {
    timeouts.delete(id);
    if (tr && (stopped || ep !== currentEpoch)) return;
    fn(...a);
  }, ms, ...args);
  if (tr) timeouts.add(id);
  return id;
};
window.clearTimeout = (id) => { timeouts.delete(id); return origCT(id); };

EventTarget.prototype.addEventListener = function(type, fn, opts) {
  if (tracking && !(this === window && type === "message")) {
    listeners.push({ target: this, type, fn, opts });
  }
  return origAddEL.call(this, type, fn, opts);
};

function stopAllAudio() {
  for (const src of sourceNodes) {
    try { src.stop?.(0); } catch {}
    try { src.disconnect?.(); } catch {}
  }
  sourceNodes.clear();

  for (const node of audioNodes) {
    try { node.disconnect?.(); } catch {}
  }
  audioNodes.clear();

  if (py?._module?.SDL2) {
    const sdl = py._module.SDL2;
    if (sdl.audio?.scriptProcessorNode) {
      try { sdl.audio.scriptProcessorNode.disconnect(); } catch {}
      try { sdl.audio.scriptProcessorNode.onaudioprocess = null; } catch {}
    }
    if (sdl.audioContext) {
      audioContexts.add(sdl.audioContext);
      delete sdl.audioContext;
    }
    delete sdl.audio;
  }

  for (const ctx of audioContexts) {
    try { ctx.suspend?.(); } catch {}
    try { ctx.close?.(); } catch {}
  }
  audioContexts.clear();

  document.querySelectorAll("audio, video").forEach((el) => mediaElements.add(el));
  for (const el of mediaElements) {
    try {
      el.pause?.();
      el.src = "";
      el.removeAttribute?.("src");
      el.load?.();
      el.remove?.();
    } catch {}
  }
  mediaElements.clear();
  try { window.speechSynthesis?.cancel?.(); } catch {}
}

function cleanupRuntime() {
  currentEpoch++;
  for (const id of intervals) origCI(id);
  intervals.clear();
  for (const id of rafs) origCAF(id);
  rafs.clear();
  for (const id of timeouts) origCT(id);
  timeouts.clear();
  for (const { target, type, fn, opts } of listeners.splice(0)) {
    try { origRemEL.call(target, type, fn, opts); } catch {}
  }
  stopAllAudio();
  for (const el of [window, document, document.body, canvas]) {
    if (!el) continue;
    for (const k of Object.keys(el)) {
      if (k.startsWith("on") && k !== "onpointerdown") {
        try { el[k] = null; } catch {}
      }
    }
  }
  for (const ch of [...document.head.children]) {
    if (!baseHeadNodes.has(ch)) {
      try { ch.remove(); } catch {}
    }
  }
  for (const ch of [...document.body.children]) {
    if (ch !== canvas && ch !== o && ch !== st && ch.tagName !== "SCRIPT") {
      try { ch.remove(); } catch {}
    }
  }
  st.textContent = "";
  st.style.cssText = "";
  st.style.display = "none";
  o.style.cssText = "";
  canvas.width = 960;
  canvas.height = 600;
  canvas.style.cssText = "";
  const ctx2d = canvas.getContext("2d");
  if (ctx2d) {
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  }
  canvas.onpointerdown = () => canvas.focus();
}

canvas.onpointerdown = () => canvas.focus();

async function ensurePy() {
  if (pyP) return pyP;
  isColdBoot = true;
  bootT0 = performance.now();
  return pyP = (async () => {
    o.textContent = "╔══════════════════════════════════════════════════════════════╗\\n║       PYODIDE WEBASSEMBLY PYTHON RUNTIME BOOTLOADER          ║\\n╚══════════════════════════════════════════════════════════════╝\\n";
    const hasWebGL2 = Boolean(document.createElement("canvas").getContext("webgl2"));
    const cores = navigator.hardwareConcurrency || "n/a";
    const mem = navigator.deviceMemory ? navigator.deviceMemory + " GB" : "n/a";
    bootStep("ENV", "Host: " + (navigator.platform || "Web") + " | Threads: " + cores + " | RAM: " + mem + " | COI: " + Boolean(window.crossOriginIsolated));
    bootStep("ENV", "Display: #canvas (" + canvas.width + "x" + canvas.height + ") | 2D: true | WebGL2: " + hasWebGL2 + " | WebAudio: " + Boolean(OrigAudioContext));
    bootStep("ENV", "Interrupts: " + (intBuf ? "SharedArrayBuffer SIGINT (1-byte hardware interrupt)" : "Cooperative async/sleep yield fallback"));
    bootStep("NET", "Importing Pyodide v314.0.7 ESM bootstrapper from cdn.jsdelivr.net...");

    const tImport = performance.now();
    const { loadPyodide } = await import("https://cdn.jsdelivr.net/pyodide/v314.0.7/full/pyodide.mjs");
    bootStep("NET", "ESM loader fetched in " + (performance.now() - tImport).toFixed(0) + "ms. Downloading & compiling CPython WASM + stdlib...");

    const tWasm = performance.now();
    py = await loadPyodide({ stdout: s => log(s), stderr: s => log(s, true) });
    const heapMb = py._module?.HEAPU8 ? (py._module.HEAPU8.byteLength / 1048576).toFixed(1) + " MB" : "initialized";
    bootStep("WASM", "CPython WebAssembly VM instantiated in " + (performance.now() - tWasm).toFixed(0) + "ms (Initial WASM Heap: " + heapMb + ")");

    py._module.canvas = canvas;
    py.canvas?.setCanvas2D?.(canvas);
    py.canvas?.setCanvas3D?.(canvas);
    bootStep("SDL2", "Bound HTML5 #canvas surface to Pyodide 2D & 3D rendering backends");

    if (intBuf) {
      try {
        py.setInterruptBuffer(intBuf);
        bootStep("SIGINT", "Attached SharedArrayBuffer interrupt vector to CPython VM");
      } catch (e) {
        bootStep("SIGINT", "Interrupt buffer attachment skipped: " + (e?.message || e));
      }
    }

    const tPkg = performance.now();
    bootStep("PKG", "Loading core wheel installer (micropip + packaging)...");
    await py.loadPackage(["micropip"]);
    bootStep("PKG", "micropip package manager ready in " + (performance.now() - tPkg).toFixed(0) + "ms");

    if (bootCode) {
      bootStep("HOOKS", "Installing runtime hooks (asyncio task supervisor, FFI proxy guard, Pygame/SDL audio cleanup)...");
      py.runPython(bootCode);
    }
    bootStep("READY", "Cold boot completed in " + (performance.now() - bootT0).toFixed(0) + "ms");
    return py;
  })();
}
Comlink.expose({
  configure(b, out, err, sb) { bootCode = b; onLog = out; onErr = err; if (sb) intBuf = new Uint8Array(sb); },
  async sync(files) {
    const wasLoaded = Boolean(py);
    const p = await ensurePy();
    stopped = true; tracking = false;
    try { p.runPython("_reset_workspace()"); } catch {}
    cleanupRuntime();
    for (const u of vfsBlobCache.values()) { try { origRevokeObjURL(u); } catch {} }
    vfsBlobCache.clear();
    vfsMap.clear();
    if (wasLoaded && !isColdBoot) {
      bootT0 = performance.now();
      o.textContent = "╔══════════════════════════════════════════════════════════════╗\\n║         PYODIDE PYTHON RUNTIME — WARM RELOAD SESSION         ║\\n╚══════════════════════════════════════════════════════════════╝\\n";
      const heapMb = p._module?.HEAPU8 ? (p._module.HEAPU8.byteLength / 1048576).toFixed(1) + " MB" : "n/a";
      bootStep("VM", "Reusing active CPython WASM instance | Heap: " + heapMb + " | Interrupts: " + (intBuf ? "SAB SIGINT" : "Cooperative"));
    }
    isColdBoot = false;
    let totalBytes = 0;
    const summary = [];
    for (const { name, content } of files) {
      const normName = name.replace(/^\/+/, "");
      const full = W + "/" + normName, d = full.slice(0, full.lastIndexOf("/"));
      if (d) try { p.FS.mkdirTree(d); } catch {}
      const u8 = typeof content === "string" ? new TextEncoder().encode(content) : (content instanceof Uint8Array ? content : new Uint8Array(content || 0));
      const sz = u8.byteLength || 0;
      totalBytes += sz;
      summary.push(normName + " (" + sz + " B)");
      p.FS.writeFile(full, u8);
      vfsMap.set(normName, { bytes: u8, mime: getMimeForPath(normName) });
    }
    bootStep("VFS", "Mounted " + files.length + " file(s) (" + (totalBytes / 1024).toFixed(2) + " KB) into /workspace: " + summary.join(", "));
  },
  async runFile(entry) {
    if (intBuf) intBuf[0] = 0;
    const p = await ensurePy();
    cleanupRuntime();
    try { p.runPython("_prepare_run()"); } catch {}
    stopped = false; tracking = true;
    canvas.focus();
    const fn = p.globals.get("_run_entry");
    try {
      await fn(entry);
    } finally {
      fn.destroy();
    }
  },
  stop() {
    stopped = true; tracking = false;
    if (intBuf) intBuf[0] = 2;
    try { py?.runPython("_request_stop()"); } catch {}
    cleanupRuntime();
  },
  clearOverlay() { o.textContent = ""; }
}, Comlink.windowEndpoint(window.parent));
<\/script></body></html>`;

    async function initIframeRuntime(onBusy) {
      onBusy?.(true);
      if (iframe) { try { iframe.remove(); } catch {} iframe = pyApi = null; }

      const f = document.createElement("iframe");
      f.sandbox = "allow-scripts allow-modals allow-pointer-lock allow-popups allow-same-origin";
      f.className = "w-full h-full border-0 bg-black block";
      DOM.canvasContainer.replaceChildren(f);
      iframe = f;

      return iframeReadyPromise = (async () => {
        try {
          await new Promise((res, rej) => { f.onload = res; f.onerror = rej; f.srcdoc = IFRAME_HTML; });
          pyApi = Comlink.wrap(Comlink.windowEndpoint(f.contentWindow));
          await pyApi.configure(
            PYTHON_BOOT_CODE,
            Comlink.proxy((m) => Logger.log(m, "PY_OUT")),
            Comlink.proxy((m) => Logger.log(m, "PY_ERR")),
            interruptBuffer
          );
          Logger.log(`Python worker iframe configured (SharedArrayBuffer interrupt: ${interruptBuffer ? "enabled" : "unavailable"})`, "PYODIDE");
        } catch (err) {
          Logger.log(`Failed initializing Python runner: ${err.message || err}`, "PY_ERR");
        } finally {
          onBusy?.(false);
        }
      })();
    }

    const prepareFilesForStandalone = (files) => Promise.all(
      files.map(async ({ name, content }) => {
        const isBinary = !FSUtils.TEXT_EXTS.test(name);
        if (!isBinary) {
          return { name, isBinary: false, content: FSUtils.toStr(content) };
        }
        const b64 = content instanceof Uint8Array
          ? FSUtils.toB64(content)
          : typeof content === "string"
            ? FSUtils.toB64(new TextEncoder().encode(content))
            : await FSUtils.toBase64(content);
        return { name, isBinary: true, content: b64 };
      })
    );

    const escapeHtml = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    function generateStandaloneHtml(entryName, files) {
      const safeTitle = escapeHtml(entryName);
      const safeEntryJson = FSUtils.safeJson(entryName);
      const serializedFiles = FSUtils.safeJson(files);
      const serializedBoot = FSUtils.safeJson(PYTHON_BOOT_CODE);
      const serializedMime = FSUtils.safeJson(FSUtils.ALL_MIME);
      return `<!DOCTYPE html><html lang="en" class="bg-black text-zinc-100"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${safeTitle} - Standalone</title><script src="https://unpkg.com/@tailwindcss/browser@4"><\/script><style type="text/tailwindcss">@import "tailwindcss";</style><style>*{margin:0;box-sizing:border-box}html,body{width:100vw;height:100vh;overflow:hidden;background:#000;color:#fff}#canvas{position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;outline:0}#o{position:fixed;inset:0;padding:12px;font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;overflow:auto;pointer-events:none;text-shadow:0 1px 3px rgba(0,0,0,0.95);color:#e4e4e7;white-space:pre-wrap}</style></head><body class="w-screen h-screen overflow-hidden bg-black text-zinc-100 font-mono"><canvas id="canvas" width="960" height="600" tabindex="-1"></canvas><pre id="o"></pre><div id="st" class="fixed top-2.5 right-3 z-10 px-2.5 py-1 rounded bg-zinc-900/80 border border-zinc-800 text-[11px] text-zinc-300 pointer-events-none backdrop-blur-sm">Booting Pyodide...</div><script type="module">
const st=document.getElementById("st"), o=document.getElementById("o"), canvas=document.getElementById("canvas"), t0=performance.now();
window.canvas = canvas;
window.c = canvas;
canvas.onpointerdown = () => canvas.focus();
try { localStorage.getItem("__t"); } catch {
  const ms = () => { let s = {}; return { getItem: k => Object.hasOwn(s, k) ? s[k] : null, setItem: (k, v) => { s[k] = String(v); }, removeItem: k => { delete s[k]; }, clear: () => { s = {}; }, key: i => Object.keys(s)[i] ?? null, get length() { return Object.keys(s).length; } }; };
  try { Object.defineProperty(window, "localStorage", { value: ms(), configurable: true }); Object.defineProperty(window, "sessionStorage", { value: ms(), configurable: true }); } catch {}
}
const MIME_MAP=${serializedMime}, vfsMap=new Map(), vfsBlobCache=new Map();
const VFS_ORIGIN="https://vfs.local", VFS_BASE="https://vfs.local/";
const getMime=(p)=>MIME_MAP[(p.split(".").pop()||"").toLowerCase()]||"application/octet-stream";
const OrigURL=window.URL, origCreateObjURL=OrigURL.createObjectURL.bind(OrigURL);
window.URL=class extends OrigURL{constructor(u,b){if(b!==undefined){const s=typeof b==="string"?b:String(b?.href??b);if(s.startsWith("about:")||s.startsWith("file:"))b=VFS_BASE;}super(u,b);}};
window.URL.createObjectURL=origCreateObjURL;
const isRel=(s)=>typeof s==="string"&&s.length>0&&!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(s);
const lookupVfs=(raw)=>{
  if(!raw||typeof raw!=="string")return null;
  let parsed=null;
  try{if(isRel(raw))parsed=new OrigURL(raw,VFS_BASE);else if(raw.startsWith(VFS_ORIGIN))parsed=new OrigURL(raw);}catch{return null;}
  if(!parsed||parsed.origin!==VFS_ORIGIN)return null;
  let p=decodeURIComponent(parsed.pathname).replace(/^\/+/,"");
  if(p.startsWith("workspace/"))p=p.slice(10);
  return vfsMap.has(p)?{key:p,item:vfsMap.get(p),url:parsed.href}:null;
};
const getVfsBlob=(raw)=>{const h=lookupVfs(raw);if(!h)return null;if(!vfsBlobCache.has(h.key))vfsBlobCache.set(h.key,origCreateObjURL(new Blob([h.item.bytes],{type:h.item.mime})));return vfsBlobCache.get(h.key);};
const origFetch=window.fetch.bind(window);
window.fetch=async(input,init)=>{
  const u=typeof input==="string"?input:(input instanceof URL?input.href:(input?.url||String(input)));
  const h=lookupVfs(u);
  if(h){const r=new Response(h.item.bytes,{status:200,statusText:"OK",headers:{"Content-Type":h.item.mime}});try{Object.defineProperty(r,"url",{value:h.url});}catch{}return r;}
  return origFetch(input,init);
};
const origSetAttr=Element.prototype.setAttribute;
Element.prototype.setAttribute=function(n,v){if((n==="href"||n==="src")&&typeof v==="string"){const t=this.tagName;if(t==="LINK"||t==="SCRIPT"||t==="IMG"||t==="AUDIO"||t==="VIDEO"||t==="SOURCE"){const b=getVfsBlob(v);if(b)v=b;}}return origSetAttr.call(this,n,v);};
for(const [P,pr] of [[window.HTMLLinkElement?.prototype,"href"],[window.HTMLScriptElement?.prototype,"src"],[window.HTMLImageElement?.prototype,"src"],[window.HTMLMediaElement?.prototype,"src"],[window.HTMLSourceElement?.prototype,"src"]]){
  if(!P)continue;const d=Object.getOwnPropertyDescriptor(P,pr);
  if(d?.configurable&&d.set&&d.get)try{Object.defineProperty(P,pr,{configurable:true,enumerable:d.enumerable,get:d.get,set(v){if(typeof v==="string"){const b=getVfsBlob(v);if(b)v=b;}return d.set.call(this,v);}});}catch{}
}
const print=(m)=>{ o.append(String(m ?? "") + "\\n"); if (o.textContent.length > 250000) o.textContent = "...[truncated]...\\n" + o.textContent.slice(-200000); o.scrollTop=o.scrollHeight; };
const boot=(tag,m)=>{ const dt="+"+(performance.now()-t0).toFixed(0)+"ms"; st.textContent="["+tag+"] "+m; print("["+dt+"] ["+tag+"] "+m); };
async function loadPyodideRuntime(){
  const urls=[
    "https://cdn.jsdelivr.net/pyodide/v314.0.7/full/pyodide.mjs",
    "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.mjs"
  ];
  let lastErr;
  for(const u of urls){
    try{
      const mod=await import(u);
      return { loadPyodide: mod.loadPyodide, indexURL: u.slice(0, u.lastIndexOf("/") + 1) };
    }catch(e){ lastErr=e; }
  }
  throw lastErr;
}
async function init(){
  try{
    boot("ENV", "Host: "+(navigator.platform||"Web")+" | Cores: "+(navigator.hardwareConcurrency||"n/a")+" | Canvas: "+canvas.width+"x"+canvas.height);
    boot("WASM", "Initializing Pyodide WebAssembly runtime...");
    const { loadPyodide, indexURL }=await loadPyodideRuntime();
    const pyodide=await loadPyodide({indexURL, stdout:print, stderr:print});
    if(pyodide._module) pyodide._module.canvas = canvas;
    pyodide.canvas?.setCanvas2D?.(canvas);
    pyodide.canvas?.setCanvas3D?.(canvas);
    boot("PKG", "Loading micropip & runtime hooks...");
    await pyodide.loadPackage(["micropip"]);
    pyodide.runPython(${serializedBoot});
    try{ pyodide.runPython("_reset_workspace()"); }catch{}
    const files=${serializedFiles};
    for(const f of files){
      const normName=f.name.replace(/^\/+/,"");
      const full="/workspace/"+normName;
      const d=full.slice(0,full.lastIndexOf("/")); if(d) try{pyodide.FS.mkdirTree(d)}catch{}
      let data;
      if(f.isBinary){
        const bin=atob(f.content);
        const u8=new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
        data=u8;
      }else{
        data=new TextEncoder().encode(f.content);
      }
      pyodide.FS.writeFile(full, data);
      vfsMap.set(normName, { bytes: data, mime: getMime(normName) });
    }
    boot("VFS", "Mounted "+files.length+" workspace file(s)");
    st.style.display="none";
    try{ pyodide.runPython("_prepare_run()"); }catch{}
    canvas.focus();
    const fn=pyodide.globals.get("_run_entry");
    let res;
    try{ res=await fn(${safeEntryJson}); }finally{ if(res&&typeof res.destroy==="function") try{res.destroy();}catch{} fn.destroy(); }
  }catch(e){ st.style.display=""; st.textContent="Error: "+(e?.message||e); print("[Error] "+(e?.stack||e)); }
}
init();
<\/script></body></html>`;
    }

    return {
      initIframeRuntime, prepareFilesForStandalone, generateStandaloneHtml,
      get pyApi() { return pyApi; }, get iframe() { return iframe; },
      get iframeReadyPromise() { return iframeReadyPromise; }, get interruptView() { return interruptView; }
    };
  })();
  //#endregion

  //#region 7: ArchiveAndBuiltinProjectsManager
  const Archive = (() => {
    const encodeDataUrl = (mime, code, filename) =>
      `data:${mime};charset=utf-8,${encodeURIComponent(code)}#${encodeURIComponent(filename)}`;

    const DEFAULT_BUILTIN_URLS = [
      {
        name: "HTML Neon Physics & Synth",
        lang: "HTML",
        entry: "index.html",
        url: "./examples/html/chimes/index.html"
      },
      {
        name: "JavaScript Neon Physics & Synth",
        lang: "JavaScript",
        entry: "main.js",
        url: "./examples/html/chimes/index.html"
      },
      {
        name: "TypeScript Neon Physics & Synth",
        lang: "TypeScript",
        entry: "main.ts",
        url: encodeDataUrl("text/typescript", 
`interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: number;
  freq: number;
}
document.body.className = "m-0 bg-black text-white overflow-hidden w-screen h-screen";
const canvas = document.createElement("canvas");
canvas.id = "canvas";
canvas.width = 960;
canvas.height = 600;
canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;outline:0";
const overlay = document.createElement("pre");
overlay.style.cssText = "position:fixed;inset:0;padding:12px;font:14px monospace;overflow:auto;pointer-events:none;text-shadow:0 1px 2px #000;margin:0";
document.body.replaceChildren(canvas, overlay);
const ctx = canvas.getContext("2d")!;
const W = canvas.width;
const H = canvas.height;
const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
const audioCtx = new AudioCtx();
window.addEventListener("pointerdown", () => {
  if (audioCtx.state === "suspended") audioCtx.resume();
});
function beep(freq: number = 440): void {
  try {
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.12);
  } catch {
    // Ignore audio context restrictions
  }
}
const speedChoices = [-5, -4, 4, 5];
const randomUniform = (min: number, max: number): number => min + Math.random() * (max - min);
const randomInt = (min: number, max: number): number => Math.floor(randomUniform(min, max + 1));
const randomChoice = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const balls: Ball[] = Array.from({ length: 6 }, (_, i) => ({
  x: randomUniform(80, W - 80),
  y: randomUniform(80, H - 80),
  vx: randomChoice(speedChoices),
  vy: randomChoice(speedChoices),
  r: randomInt(16, 26),
  hue: i * 55,
  freq: 280 + i * 70
}));
const msg = "TypeScript Neon Physics running! Bounces trigger WebAudio chimes.";
overlay.textContent = msg + "\\n";
console.log(msg);
function loop(): void {
  ctx.fillStyle = "rgba(10, 10, 18, 0.35)";
  ctx.fillRect(0, 0, W, H);
  for (const b of balls) {
    b.x += b.vx;
    b.y += b.vy;
    if (b.x - b.r < 0 || b.x + b.r > W) {
      b.vx *= -1;
      beep(b.freq);
    }
    if (b.y - b.r < 0 || b.y + b.r > H) {
      b.vy *= -1;
      beep(b.freq * 1.25);
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = \`hsl(\${b.hue}, 90%, 60%)\`;
    ctx.fill();
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
`, "main.ts")
      },
      {
        name: "Python Neon Physics & Synth",
        lang: "Python",
        entry: "main.py",
        url: encodeDataUrl("text/x-python", 
`import asyncio, math, random, js
from pyodide.ffi import create_proxy
ctx = canvas.getContext("2d")
W, H = canvas.width, canvas.height
audio_ctx = js.AudioContext.new()
def beep(freq=440):
    try:
        if audio_ctx.state == "suspended":
            audio_ctx.resume()
        osc = audio_ctx.createOscillator()
        gain = audio_ctx.createGain()
        osc.type = "sine"
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.06, audio_ctx.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, audio_ctx.currentTime + 0.12)
        osc.connect(gain)
        gain.connect(audio_ctx.destination)
        osc.start()
        osc.stop(audio_ctx.currentTime + 0.12)
    except Exception:
        pass
balls = [
    {"x": random.uniform(80, W-80), "y": random.uniform(80, H-80),
     "vx": random.choice([-5, -4, 4, 5]), "vy": random.choice([-5, -4, 4, 5]),
     "r": random.randint(16, 26), "hue": i * 55, "freq": 280 + i * 70}
    for i in range(6)
]
print("Python Neon Physics running! Bounces trigger WebAudio chimes.")
while True:
    ctx.fillStyle = "rgba(10, 10, 18, 0.35)"
    ctx.fillRect(0, 0, W, H)
    for b in balls:
        b["x"] += b["vx"]
        b["y"] += b["vy"]
        if b["x"] - b["r"] < 0 or b["x"] + b["r"] > W:
            b["vx"] *= -1
            beep(b["freq"])
        if b["y"] - b["r"] < 0 or b["y"] + b["r"] > H:
            b["vy"] *= -1
            beep(b["freq"] * 1.25)
        ctx.beginPath()
        ctx.arc(b["x"], b["y"], b["r"], 0, math.pi * 2)
        ctx.fillStyle = f"hsl({b['hue']}, 90%, 60%)"
        ctx.fill()
    await asyncio.sleep(1 / 60)
`, "main.py")        
      }
    ];

    const IGNORED_DIR_NAMES = new Set([
      "node_modules", ".git", "dist", "build", ".next", "coverage", "out",
      ".vscode", ".idea", "__pycache__", "__macosx", ".venv", "venv", ".pytest_cache", ".mypy_cache"
    ]);
    const PROJECT_MARKER_FILES = new Set([
      "index.html", "index.htm", "main.py", "app.py", "index.py", "run.py",
      "main.ts", "index.ts", "main.tsx", "index.tsx", "app.tsx", "main.js", "index.js",
      "package.json", "tsconfig.json", "pyproject.toml", "requirements.txt"
    ]);
    const INTERNAL_PROJECT_SUBDIRS = new Set([
      "src", "lib", "app", "public", "assets", "static", "styles", "css",
      "js", "ts", "components", "utils", "helpers", "modules", "scripts",
      "data", "media", "fonts", "images", "img", "audio", "sounds", "shaders", "models",
      "runtime", "core", "engine", "world", "physics", "rendering", "render", "ui", "ai",
      "pkg", "packages", "config", "resources", "res"
    ]);
    const ENTRY_PRIORITY = [
      "index.html", "index.htm", "main.py", "index.tsx", "app.tsx", "main.tsx",
      "app.py", "index.py", "run.py", "index.ts", "main.ts", "index.js", "main.js"
    ];

    function getBuiltinConfig() {
      const ext = window.BUILTIN_PROJECTS || document.builtinProjects;
      const folders = ["./examples", "./projects", "./builtin"];
      const urls = [];
      if (typeof ext === "string") {
        folders.unshift(ext);
      } else if (Array.isArray(ext)) {
        urls.push(...ext);
      } else if (ext && typeof ext === "object") {
        if (typeof ext.folder === "string") folders.unshift(ext.folder);
        if (Array.isArray(ext.folders)) folders.unshift(...ext.folders);
        if (Array.isArray(ext.urls)) urls.push(...ext.urls);
      }
      if (Array.isArray(window.BUILTIN_URLS)) urls.push(...window.BUILTIN_URLS);
      if (typeof window.BUILTIN_FOLDER === "string") folders.unshift(window.BUILTIN_FOLDER);
      urls.push(...DEFAULT_BUILTIN_URLS);
      const normFolders = folders
        .filter((f) => typeof f === "string" && f.trim())
        .map((f) => f.trim().replace(/\/\*+$/, "").replace(/\/+$/, ""));
      return { folders: [...new Set(normFolders)], urls };
    }

    async function extractZipEntries(zipBytesOrFile) {
      const u8 = zipBytesOrFile instanceof Uint8Array
        ? zipBytesOrFile
        : new Uint8Array(await zipBytesOrFile.arrayBuffer());
      const data = await new Promise((res, rej) => fflate.unzip(u8, (e, d) => (e ? rej(e) : res(d))));
      const rawEntries = Object.entries(data)
        .filter(([k]) => !k.endsWith("/"))
        .map(([k, content]) => ({ name: FSUtils.sanitizePath(k), content }))
        .filter((e) => e.name);
      if (!rawEntries.length) return [];
      const rootPrefix = FSUtils.stripRoot(rawEntries.map((e) => e.name));
      return rawEntries.map((e) => ({
        name: rootPrefix && e.name.startsWith(rootPrefix) ? e.name.slice(rootPrefix.length) : e.name,
        content: FSUtils.TEXT_EXTS.test(e.name) ? fflate.strFromU8(e.content) : e.content
      })).filter((e) => e.name);
    }

    async function parseUploadedFiles(fileList) {
      const fileMap = new Map();
      const files = [...fileList];
      const rootPrefix = FSUtils.stripRoot(files.map((f) => (f.webkitRelativePath || "").replaceAll("\\", "/")));

      for (const f of files) {
        if (FSUtils.isZip(f.name)) {
          const entries = await extractZipEntries(f);
          for (const e of entries) fileMap.set(e.name, e.content);
        } else {
          const raw = (f.webkitRelativePath || f.name).replaceAll("\\", "/");
          const stripped = rootPrefix && raw.startsWith(rootPrefix) ? raw.slice(rootPrefix.length) : raw;
          const name = FSUtils.sanitizePath(stripped);
          if (name) fileMap.set(name, FSUtils.TEXT_EXTS.test(name) ? await f.text() : new Uint8Array(await f.arrayBuffer()));
        }
      }
      return Array.from(fileMap, ([name, content]) => ({ name, content }));
    }

    function inferFileNameFromUrl(url, fallback = "main.js") {
      if (url.startsWith("data:")) {
        const hashIdx = url.indexOf("#");
        return hashIdx > -1 ? decodeURIComponent(url.slice(hashIdx + 1)) : fallback;
      }
      try {
        const u = new URL(url, window.location.href);
        const seg = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "");
        return seg || fallback;
      } catch {
        return url.split(/[?#]/)[0].split("/").filter(Boolean).pop() || fallback;
      }
    }

    function pickProjectEntry(paths = []) {
      if (!paths.length) return "";
      const sorted = [...paths].sort((a, b) => {
        const da = a.split("/").length, db = b.split("/").length;
        return da !== db ? da - db : a.localeCompare(b);
      });
      for (const cand of ENTRY_PRIORITY) {
        const exact = sorted.find((p) => p.toLowerCase() === cand);
        if (exact) return exact;
      }
      for (const cand of ENTRY_PRIORITY) {
        const byBase = sorted.find((p) => p.split("/").at(-1)?.toLowerCase() === cand);
        if (byBase) return byBase;
      }
      return sorted.find((p) => FSUtils.isRunnable(p)) || sorted[0];
    }

    async function fetchRawUrl(url, asText = true) {
      if (url.startsWith("data:")) {
        const withoutHash = url.split("#")[0];
        const commaIdx = withoutHash.indexOf(",");
        const meta = withoutHash.slice(0, commaIdx);
        const body = withoutHash.slice(commaIdx + 1);
        if (meta.includes(";base64")) {
          const bin = atob(body);
          const u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
          return asText ? new TextDecoder().decode(u8) : u8;
        }
        const text = decodeURIComponent(body);
        return asText ? text : new TextEncoder().encode(text);
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
      return asText ? await res.text() : new Uint8Array(await res.arrayBuffer());
    }

    function normalizeDescriptor(item, baseUrl = "") {
      const resolveUrl = (u) => {
        if (!u || u.startsWith("data:") || /^(?:https?:|blob:)/i.test(u)) return u;
        if (!baseUrl) return u;
        return `${baseUrl.replace(/\/+$/, "")}/${u.replace(/^\.?\//, "")}`;
      };

      if (typeof item === "string") {
        const resolved = resolveUrl(item);
        const fileName = inferFileNameFromUrl(resolved);
        if (!FSUtils.isRunnable(fileName)) return null;
        const lang = FSUtils.detectLangLabel(fileName);
        return {
          id: `url:${resolved}`,
          name: fileName,
          lang,
          entry: FSUtils.isZip(fileName) ? "" : fileName,
          url: resolved
        };
      }

      if (item && typeof item === "object") {
        const url = item.url ? resolveUrl(item.url) : "";
        const urls = Array.isArray(item.urls) ? item.urls.map(resolveUrl) : null;
        const files = Array.isArray(item.files) ? item.files : null;
        const entry = item.entry || (url ? inferFileNameFromUrl(url) : urls?.[0] ? inferFileNameFromUrl(urls[0]) : "");
        const lang = item.lang || FSUtils.detectLangLabel(entry || url || item.name || "");
        const name = item.name || entry || "Project";
        const resolvedBase = item.baseUrl
          ? resolveUrl(item.baseUrl)
          : item.folder
            ? resolveUrl(item.folder)
            : baseUrl;
        return {
          id: item.id || `proj:${name}:${url || resolvedBase || (urls ? urls[0] : "inline")}`,
          name,
          lang,
          entry,
          url,
          urls,
          files,
          baseUrl: resolvedBase
        };
      }
      return null;
    }

    async function fetchHtmlDirEntries(dirUrl) {
      const cleanDir = dirUrl.replace(/\/+$/, "");
      const res = await fetch(`${cleanDir}/`);
      if (!res.ok) return null;
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("text/html")) return null;
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      const baseResolved = new URL(`${cleanDir}/`, window.location.href);
      const subdirs = [];
      const files = [];
      const seenUrls = new Set();

      for (const a of doc.querySelectorAll("a[href]")) {
        const rawHref = a.getAttribute("href") || "";
        if (!rawHref || rawHref.startsWith("?") || rawHref.startsWith("#") || rawHref === "../" || rawHref === "./") continue;
        let resolved;
        try { resolved = new URL(rawHref, baseResolved); } catch { continue; }
        if (!resolved.href.startsWith(baseResolved.href) || resolved.href === baseResolved.href) continue;
        const rel = decodeURIComponent(resolved.href.slice(baseResolved.href.length));
        if (!rel || rel.startsWith(".")) continue;

        const cleanRel = rel.replace(/\/+$/, "");
        const seg = cleanRel.split("/")[0];
        if (!seg || seg.startsWith(".") || IGNORED_DIR_NAMES.has(seg.toLowerCase())) continue;

        const isDir = rel.endsWith("/")
          || a.classList.contains("folder")
          || /(?:^|\b|_|-)(?:dir|directory|folder)(?:\b|_|-|$)/i.test(a.className || "")
          || /^(?:dir|directory|folder)$/i.test(a.getAttribute("data-type") || "")
          || a.textContent.trim().endsWith("/")
          || Boolean(a.querySelector("svg.octicon-file-directory, .fa-folder, .folder-icon"));

        const normHref = isDir ? resolved.href.replace(/\/+$/, "") : resolved.href;
        if (seenUrls.has(normHref)) continue;
        seenUrls.add(normHref);

        if (isDir) {
          subdirs.push({ name: cleanRel, url: normHref });
        } else if (!cleanRel.endsWith(".DS_Store") && cleanRel !== "Thumbs.db") {
          files.push({ name: cleanRel, url: resolved.href });
        }
      }
      return { subdirs, files, baseHref: baseResolved.href };
    }

    async function collectAllFilesInProjectDir(dirUrl, visited, depth = 0, maxDepth = 8) {
      if (depth > maxDepth || visited.has(dirUrl)) return [];
      visited.add(dirUrl);
      const listing = await fetchHtmlDirEntries(dirUrl).catch(() => null);
      if (!listing) return [];
      const out = listing.files.map((f) => f.url);
      if (depth < maxDepth && listing.subdirs.length) {
        const nested = await Promise.all(
          listing.subdirs.map((sd) => collectAllFilesInProjectDir(sd.url, visited, depth + 1, maxDepth))
        );
        for (const arr of nested) out.push(...arr);
      }
      return out;
    }

    async function parseManifestAt(dirUrl, manifestName, relPrefix, depth, maxDepth, visited, allowMapObject = false) {
      try {
        const res = await fetch(`${dirUrl}/${manifestName}`);
        if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return null;
        const data = await res.json();
        const list = Array.isArray(data)
          ? data
          : Array.isArray(data?.projects)
            ? data.projects
            : Array.isArray(data?.examples)
              ? data.examples
              : Array.isArray(data?.files)
                ? data.files
                : (allowMapObject && data && typeof data === "object" && !data.icons && !data.short_name)
                  ? Object.entries(data).map(([name, val]) => (typeof val === "string" ? { name, url: val } : { name, ...val }))
                  : null;
        if (!list?.length) return null;
        const out = [];
        for (const item of list) {
          if (typeof item === "string" && item.endsWith("/")) {
            const subName = item.replace(/^\/+|\/+$/g, "");
            const subRel = relPrefix ? `${relPrefix}/${subName}` : subName;
            out.push(...await scanDirRecursive(`${dirUrl}/${subName}`, subRel, depth + 1, maxDepth, visited));
          } else {
            const desc = normalizeDescriptor(item, dirUrl);
            if (desc) out.push(desc);
          }
        }
        return out.length ? out : null;
      } catch {
        return null;
      }
    }

    async function scanDirRecursive(dirUrl, relPrefix = "", depth = 0, maxDepth = 8, visited = new Set()) {
      const cleanDir = dirUrl.replace(/\/+$/, "");
      if (depth > maxDepth || visited.has(cleanDir)) return [];
      visited.add(cleanDir);

      if (depth === 0) {
        for (const mName of ["manifest.json", "index.json", "projects.json"]) {
          const fromManifest = await parseManifestAt(cleanDir, mName, relPrefix, depth, maxDepth, visited, true);
          if (fromManifest) return fromManifest;
        }
      }

      const listing = await fetchHtmlDirEntries(cleanDir).catch(() => null);
      if (!listing) return [];

      const { subdirs, files, baseHref } = listing;
      const runnableFiles = files.filter((f) => FSUtils.isRunnable(f.name));
      const zipFiles = runnableFiles.filter((f) => FSUtils.isZip(f.name));
      const nonZipRunnable = runnableFiles.filter((f) => !FSUtils.isZip(f.name));
      const hasProjectMarker = files.some((f) => PROJECT_MARKER_FILES.has(f.name.toLowerCase()));
      const allSubdirsInternal = subdirs.length > 0 && subdirs.every((sd) => INTERNAL_PROJECT_SUBDIRS.has(sd.name.toLowerCase()));

      if (depth >= 1 && !hasProjectMarker && !nonZipRunnable.length) {
        const manifestFile = files.find((f) => /^(?:manifest|index|projects)\.json$/i.test(f.name));
        if (manifestFile) {
          const fromManifest = await parseManifestAt(cleanDir, manifestFile.name, relPrefix, depth, maxDepth, visited, false);
          if (fromManifest) return fromManifest;
        }
      }

      const isProjectRoot = depth >= 1 && (
        hasProjectMarker ||
        (nonZipRunnable.length > 0 && (subdirs.length === 0 || allSubdirsInternal))
      );

      if (isProjectRoot) {
        const projectFileUrls = files.map((f) => f.url);
        for (const sd of subdirs) {
          projectFileUrls.push(...await collectAllFilesInProjectDir(sd.url, visited, depth + 1, maxDepth));
        }
        const relPaths = projectFileUrls.map((u) => {
          const r = new URL(u, window.location.href).href;
          return r.startsWith(baseHref) ? decodeURIComponent(r.slice(baseHref.length)) : inferFileNameFromUrl(u);
        });
        const entry = pickProjectEntry(relPaths);
        const projName = relPrefix || cleanDir.split("/").pop() || "Project";
        const desc = normalizeDescriptor({
          name: projName,
          entry,
          urls: projectFileUrls
        }, cleanDir);
        return desc ? [desc] : [];
      }

      const found = [];
      for (const f of zipFiles) {
        const projName = relPrefix ? `${relPrefix}/${f.name}` : f.name;
        const desc = normalizeDescriptor({ name: projName, url: f.url }, cleanDir);
        if (desc) found.push(desc);
      }
      for (const f of nonZipRunnable) {
        const projName = relPrefix ? `${relPrefix}/${f.name}` : f.name;
        const desc = normalizeDescriptor({ name: projName, url: f.url }, cleanDir);
        if (desc) found.push(desc);
      }
      if (depth < maxDepth) {
        const subResults = await Promise.all(
          subdirs.map((sd) => {
            const nextPrefix = relPrefix ? `${relPrefix}/${sd.name}` : sd.name;
            return scanDirRecursive(sd.url, nextPrefix, depth + 1, maxDepth, visited);
          })
        );
        for (const arr of subResults) found.push(...arr);
      }
      return found;
    }

    async function scanFolderListing(folderUrl) {
      return scanDirRecursive(folderUrl);
    }

    async function discoverBuiltins() {
      const { folders, urls } = getBuiltinConfig();
      const folderResults = (await Promise.all(folders.map(scanFolderListing))).flat();
      const discoveredFileUrls = new Set();
      for (const item of folderResults) {
        if (item.url) {
          try { discoveredFileUrls.add(new URL(item.url, window.location.href).href); } catch {}
        }
        if (Array.isArray(item.urls)) {
          for (const u of item.urls) {
            try { discoveredFileUrls.add(new URL(u, window.location.href).href); } catch {}
          }
        }
      }
      const urlResults = urls
        .map((u) => normalizeDescriptor(u))
        .filter((item) => {
          if (!item) return false;
          if (item.url && !item.url.startsWith("data:")) {
            try {
              const abs = new URL(item.url, window.location.href).href;
              if (discoveredFileUrls.has(abs)) return false;
            } catch {}
          }
          return true;
        });
      const seen = new Set();
      return [...folderResults, ...urlResults].filter((item) => {
        if (!item || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    }

    function extractManifestPaths(text = "") {
      const out = new Set();
      const re = /(['"`])((?:\.\.?\/|\/)?[a-zA-Z0-9_.\-/]+\.(?:py|pyi|css|js|mjs|ts|tsx|jsx|json|txt|md|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|wasm|mp3|wav|ogg|html?|toml|ya?ml))\1/gi;
      let m;
      while ((m = re.exec(text)) !== null) {
        const p = FSUtils.sanitizePath(m[2]);
        if (p && !/^(?:https?:|data:|blob:)/i.test(m[2])) out.add(p);
      }
      return [...out];
    }

    function extractRelativeJsImports(text = "") {
      const out = new Set();
      const staticRe = /^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?(['"`])(\.\.?\/[^'"`]+)\1/gm;
      const dynRe = /\bimport\s*\(\s*(['"`])(\.\.?\/[^'"`]+)\1\s*\)/g;
      for (const re of [staticRe, dynRe]) {
        let m;
        while ((m = re.exec(text)) !== null) out.add(FSUtils.splitQuery(m[2]).cleanPath);
      }
      return [...out];
    }

    async function loadProjectFiles(project) {
      if (Array.isArray(project.files) && project.files.length) {
        if (project.files[0]?.content !== undefined) {
          return project.files.map((f) => ({
            name: FSUtils.sanitizePath(f.name),
            content: f.content
          })).filter((f) => f.name);
        }
        const resolvedBase = project.baseUrl ? `${project.baseUrl.replace(/\/+$/, "")}/` : "";
        const loaded = await Promise.all(
          project.files.map(async (f) => {
            const rawName = typeof f === "string" ? f : f.name;
            const rawUrl = typeof f === "string"
              ? (resolvedBase ? `${resolvedBase}${f.replace(/^\.?\//, "")}` : f)
              : (f.url || (resolvedBase ? `${resolvedBase}${rawName.replace(/^\.?\//, "")}` : rawName));
            const fileName = FSUtils.sanitizePath(rawName || inferFileNameFromUrl(rawUrl, project.entry || "main.js"));
            if (!fileName) return null;
            const content = await fetchRawUrl(rawUrl, FSUtils.TEXT_EXTS.test(fileName));
            return { name: fileName, content };
          })
        );
        return loaded.filter(Boolean);
      }

      if (project.url && FSUtils.isZip(inferFileNameFromUrl(project.url))) {
        const u8 = await fetchRawUrl(project.url, false);
        return extractZipEntries(u8);
      }

      let targetUrls = Array.isArray(project.urls) && project.urls.length
        ? project.urls
        : project.url
          ? [project.url]
          : [];

      if (!targetUrls.length && project.baseUrl) {
        targetUrls = await collectAllFilesInProjectDir(project.baseUrl, new Set());
      }

      const baseHref = project.baseUrl
        ? new URL(`${project.baseUrl.replace(/\/+$/, "")}/`, window.location.href).href
        : "";

      const fetched = await Promise.all(
        targetUrls.map(async (u) => {
          let relName = "";
          if (baseHref) {
            try {
              const abs = new URL(u, window.location.href).href;
              if (abs.startsWith(baseHref)) relName = decodeURIComponent(abs.slice(baseHref.length));
            } catch {}
          }
          const fileName = FSUtils.sanitizePath(relName || inferFileNameFromUrl(u, project.entry || "main.js"));
          const isText = FSUtils.TEXT_EXTS.test(fileName);
          const content = await fetchRawUrl(u, isText);
          return { name: fileName, content };
        })
      );

      if (fetched.length === 1 && FSUtils.isHtml(fetched[0].name) && !project.url?.startsWith("data:")) {
        const htmlName = fetched[0].name;
        const htmlDir = FSUtils.getDir(htmlName);
        const toWorkspaceName = (relRef) => {
          const clean = FSUtils.sanitizePath(FSUtils.splitQuery(relRef).cleanPath);
          if (!clean) return "";
          return htmlDir && htmlDir !== "." ? FSUtils.sanitizePath(`${htmlDir}/${clean}`) : clean;
        };

        const htmlContent = FSUtils.toStr(fetched[0].content);
        const doc = new DOMParser().parseFromString(htmlContent, "text/html");
        const base = new URL(targetUrls[0], window.location.href);
        const htmlDirUrl = new URL(".", base).href;
        const existing = new Set(fetched.map((f) => f.name));

        // 1. Try directory listing on the HTML file's folder first
        const dirUrls = await collectAllFilesInProjectDir(htmlDirUrl.replace(/\/+$/, ""), new Set()).catch(() => []);
        if (dirUrls.length) {
          const dirLoaded = (await Promise.all(
            dirUrls.map(async (u) => {
              try {
                const abs = new URL(u, window.location.href).href;
                if (!abs.startsWith(htmlDirUrl)) return null;
                const relRef = decodeURIComponent(abs.slice(htmlDirUrl.length));
                const wsName = toWorkspaceName(relRef);
                if (!wsName || existing.has(wsName)) return null;
                existing.add(wsName);
                const content = await fetchRawUrl(abs, FSUtils.TEXT_EXTS.test(wsName));
                return { name: wsName, content };
              } catch {
                return null;
              }
            })
          )).filter(Boolean);
          fetched.push(...dirLoaded);
        }

        // 2. Follow <script src>, <link href>, relative JS imports, and manifest/boot asset paths
        const tryFetchRel = async (wsName, rawRelUrl) => {
          if (!wsName || existing.has(wsName)) return null;
          existing.add(wsName);
          try {
            const absUrl = new URL(rawRelUrl, base).href;
            const content = await fetchRawUrl(absUrl, FSUtils.TEXT_EXTS.test(wsName));
            return { name: wsName, content };
          } catch {
            return null;
          }
        };

        const initialLinked = [];
        for (const el of doc.querySelectorAll("script[src], link[rel~='stylesheet'][href]")) {
          const ref = el.getAttribute("src") || el.getAttribute("href");
          if (!ref || /^(?:https?:|data:|blob:|\/\/)/i.test(ref)) continue;
          const cleanRef = FSUtils.splitQuery(ref).cleanPath;
          initialLinked.push({ wsName: toWorkspaceName(cleanRef), rawRelUrl: cleanRef });
        }

        const queue = (await Promise.all(initialLinked.map((x) => tryFetchRel(x.wsName, x.rawRelUrl)))).filter(Boolean);
        fetched.push(...queue);

        const scannedForManifest = new Set();
        while (queue.length) {
          const item = queue.shift();
          if (scannedForManifest.has(item.name)) continue;
          scannedForManifest.add(item.name);

          const text = FSUtils.toStr(item.content);
          const pending = [];

          if (FSUtils.isTsOrJs(item.name)) {
            const itemDir = FSUtils.getDir(item.name);
            for (const relImp of extractRelativeJsImports(text)) {
              const resolvedWs = FSUtils.sanitizePath(itemDir === "." ? relImp : FSUtils.joinPath(itemDir, relImp));
              const relToHtml = htmlDir && htmlDir !== "." && resolvedWs.startsWith(htmlDir + "/")
                ? resolvedWs.slice(htmlDir.length + 1)
                : resolvedWs;
              if (resolvedWs && !existing.has(resolvedWs)) {
                pending.push({ wsName: resolvedWs, rawRelUrl: relToHtml });
              }
            }
          }

          if (/(?:manifest|boot)\.(?:[jt]s|json)$/i.test(item.name) || /\b(?:workspace|pyodide_hooks)\b/i.test(text)) {
            for (const p of extractManifestPaths(text)) {
              const wsName = toWorkspaceName(p);
              if (wsName && !existing.has(wsName)) {
                pending.push({ wsName, rawRelUrl: p });
              }
            }
          }

          if (pending.length) {
            const loaded = (await Promise.all(pending.map((x) => tryFetchRel(x.wsName, x.rawRelUrl)))).filter(Boolean);
            fetched.push(...loaded);
            queue.push(...loaded);
          }
        }
      }

      return fetched.filter((f) => f.name);
    }

    return { parseUploadedFiles, discoverBuiltins, loadProjectFiles };
  })();
  //#endregion

  //#region 8: UIControllerAndAppBootstrap
  (() => {
    let projectFiles = [], builtinProjects = [], activeBuiltinId = "";
    let isRunning = false, pyExecuting = false, activeRuntime = null, busy = false;
    let currentRunId = 0, activePyRunPromise = null;

    const getByteSize = (c) => (typeof c === "string" ? new TextEncoder().encode(c).byteLength : (c?.byteLength || 0));

    const findDefaultEntry = (files, preferred = "") => {
      if (preferred && files.some((f) => f.name === preferred)) return preferred;
      const cands = ["index.html", "main.py", "index.tsx", "app.tsx", "main.tsx", "app.py", "index.py", "run.py", "index.ts", "main.ts", "index.js", "main.js"];
      for (const c of cands) {
        const f = files.find((x) => x.name.split("/").at(-1)?.toLowerCase() === c);
        if (f) return f.name;
      }
      return (files.find((f) => FSUtils.isPy(f.name) || FSUtils.isTsOrJs(f.name) || FSUtils.isHtml(f.name)) ?? files[0])?.name || "";
    };

    const getSelectedEntryName = () => {
      const val = DOM.entrySelect.value || "";
      if (val.startsWith("file:")) return val.slice(5);
      return findDefaultEntry(projectFiles);
    };

    const syncUnifiedSelectors = (selectedEntry = "") => {
      const groups = [];
      if (projectFiles.length) {
        const opts = projectFiles
          .map((f) => `<option value="file:${f.name}">[${FSUtils.detectLangLabel(f.name)}] ${f.name}</option>`)
          .join("");
        groups.push(`<optgroup label="📂 Current Project Files">${opts}</optgroup>`);
      }
      if (builtinProjects.length) {
        const opts = builtinProjects
          .map((p) => `<option value="builtin:${p.id}">[${p.lang}] ${p.name}</option>`)
          .join("");
        groups.push(`<optgroup label="📦 Built-in Projects (Folder & URLs)">${opts}</optgroup>`);
      }

      const combinedHtml = groups.join("") || "<option value=''>No projects available</option>";
      DOM.entrySelect.innerHTML = combinedHtml;
      DOM.builtinSelect.innerHTML = combinedHtml;

      const targetVal = selectedEntry && projectFiles.some((f) => f.name === selectedEntry)
        ? `file:${selectedEntry}`
        : activeBuiltinId
          ? `builtin:${activeBuiltinId}`
          : projectFiles.length
            ? `file:${findDefaultEntry(projectFiles)}`
            : builtinProjects.length
              ? `builtin:${builtinProjects[0].id}`
              : "";

      if (targetVal) {
        DOM.entrySelect.value = targetVal;
        DOM.builtinSelect.value = targetVal;
      }
    };

    const updateUI = (isBusy = busy) => {
      busy = isBusy;
      const hasAny = projectFiles.length > 0 || builtinProjects.length > 0;
      DOM.fileInput.disabled = DOM.folderInput.disabled = false;
      DOM.builtinSelect.disabled = busy || !hasAny;
      DOM.loadBuiltinBtn.disabled = busy || !hasAny;
      DOM.refreshBuiltinBtn.disabled = busy;
      DOM.entrySelect.disabled = busy || !hasAny;
      DOM.runBtn.disabled = busy || !hasAny;
      DOM.downloadBtn.disabled = busy || projectFiles.length === 0;
      DOM.stopBtn.disabled = !isRunning;
    };

    const expandViewport = () => {
      DOM.runnerViewport.classList.remove("hidden");
      DOM.runnerViewport.classList.add("flex");
      DOM.mainDashboard.classList.add("hidden");
      DOM.viewActiveBtn.classList.remove("hidden");
    };

    const collapseViewport = () => {
      DOM.runnerViewport.classList.add("hidden");
      DOM.runnerViewport.classList.remove("flex");
      DOM.mainDashboard.classList.remove("hidden");
    };

    async function stopExecution(silent = false) {
      currentRunId++;
      const wasRunning = isRunning || pyExecuting || activeRuntime !== null;
      const prevRuntime = activeRuntime;

      DOM.resetSandbox();

      if (PythonRuntime.interruptView) PythonRuntime.interruptView[0] = 2;
      try { await PythonRuntime.pyApi?.stop(); } catch {}

      if (!silent && wasRunning) {
        Logger.log(`Execution stopped (runtime: ${prevRuntime === "py" ? "Python/Pyodide" : "TypeScript/JS Sandbox"}).`, "RUNTIME");
      }

      if (pyExecuting && activePyRunPromise) {
        const stoppedCleanly = await Promise.race([
          activePyRunPromise.then(() => true, () => true),
          new Promise((res) => setTimeout(() => res(false), 300))
        ]);
        if (!stoppedCleanly) {
          Logger.log("Python runner did not yield within 300ms; hard-resetting Pyodide iframe...", "WARN");
          try { await PythonRuntime.initIframeRuntime(updateUI); } catch {}
        }
      }

      isRunning = false;
      pyExecuting = false;
      activeRuntime = null;
      activePyRunPromise = null;
      Logger.flush();
      updateUI(false);
    }

    async function exportEntry(target) {
      updateUI(true);
      try {
        const triggerDownload = (html, fileName) => {
          const a = Object.assign(document.createElement("a"), {
            href: URL.createObjectURL(new Blob([html], { type: "text/html" })),
            download: fileName,
            style: "display:none"
          });
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
          Logger.log(`Exported ${fileName} (${(html.length / 1024).toFixed(1)} KB)`, "EXPORT");
        };

        if (FSUtils.isPy(target.name)) {
          Logger.log(`Exporting standalone Python HTML for ${target.name}...`, "EXPORT");
          const html = PythonRuntime.generateStandaloneHtml(target.name, await PythonRuntime.prepareFilesForStandalone(projectFiles));
          const fileName = `${target.name.split("/").pop().replace(/\.[^.]+$/, "") || "py_app"}.standalone.html`;
          triggerDownload(html, fileName);
        } else {
          Logger.log(`Exporting standalone JS/TS HTML bundle for ${target.name}...`, "EXPORT");
          const html = await Bundler.buildStandalone(target, projectFiles);
          const fileName = `${target.name.split("/").pop().replace(/\.[^.]+$/, "") || "bundle"}.standalone.html`;
          triggerDownload(html, fileName);
        }
      } catch (e) {
        Logger.log(`Export Error: ${e?.stack || e?.message || e}`, "ERR");
        DOM.logsDrawer.classList.remove("translate-y-full");
      } finally {
        updateUI(false);
      }
    }

    async function execEntry(download = false, explicitEntryName = "") {
      const entryName = explicitEntryName || getSelectedEntryName();
      let target = projectFiles.find((f) => f.name === entryName) || projectFiles[0];
      if (!target) return;
      if (download) {
        if (!FSUtils.isRunnable(target.name)) {
          const fallbackEntry = findDefaultEntry(projectFiles);
          target = projectFiles.find((f) => f.name === fallbackEntry) || target;
        }
        return exportEntry(target);
      }

      await stopExecution(true);
      const runId = ++currentRunId;
      syncUnifiedSelectors(target.name);
      expandViewport();

      const langLabel = FSUtils.detectLangLabel(target.name);
      const sizeKb = (getByteSize(target.content) / 1024).toFixed(2);

      if (FSUtils.isPy(target.name)) {
        if (PythonRuntime.interruptView) PythonRuntime.interruptView[0] = 0;
        isRunning = true;
        pyExecuting = true;
        activeRuntime = "py";
        updateUI(false);
        DOM.sandbox.classList.add("hidden");
        DOM.canvasContainer.classList.remove("hidden");
        PythonRuntime.iframe?.contentWindow?.focus();

        const runTask = (async () => {
          try {
            await PythonRuntime.iframeReadyPromise;
            if (runId !== currentRunId) return;
            Logger.log(`Starting [${langLabel}] ${target.name} (${sizeKb} KB, ${projectFiles.length} workspace file(s))...`, "RUNTIME");
            const t0 = performance.now();
            await PythonRuntime.pyApi.sync(projectFiles.map((f) => ({ name: f.name, content: f.content })));
            if (runId !== currentRunId) return;
            await PythonRuntime.pyApi.runFile(target.name);
            if (runId !== currentRunId) return;
            Logger.log(`Python script ${target.name} finished in ${(performance.now() - t0).toFixed(0)}ms`, "PERF");
          } catch (err) {
            if (runId !== currentRunId) return;
            Logger.log(`Python Runtime Error: ${err?.stack || err?.message || err}`, "PY_ERR");
            DOM.logsDrawer.classList.remove("translate-y-full");
            isRunning = false;
            activeRuntime = null;
          } finally {
            if (runId === currentRunId) {
              pyExecuting = false;
              activePyRunPromise = null;
              Logger.flush();
              updateUI(false);
            }
          }
        })();

        activePyRunPromise = runTask;
        await runTask;
      } else {
        isRunning = true;
        activeRuntime = "js";
        updateUI(true);
        try {
          Logger.log(`Starting [${langLabel}] ${target.name} (${sizeKb} KB, ${projectFiles.length} workspace file(s))...`, "RUNTIME");
          const html = await Bundler.buildStandalone(target, projectFiles);
          if (runId !== currentRunId) return;
          DOM.canvasContainer.classList.add("hidden");
          const sandbox = DOM.resetSandbox();
          sandbox.classList.remove("hidden");
          sandbox.srcdoc = html;
          Logger.log(`Mounted sandbox iframe (${(html.length / 1024).toFixed(1)} KB srcdoc)`, "RUNTIME");
        } catch (e) {
          if (runId !== currentRunId) return;
          Logger.log(`Build Error: ${e?.stack || e?.message || e}`, "ERR");
          DOM.logsDrawer.classList.remove("translate-y-full");
          isRunning = false;
          activeRuntime = null;
        } finally {
          if (runId === currentRunId) updateUI(false);
        }
      }
    }

    async function handleSelectionActivation(rawVal) {
      if (!rawVal) return;
      if (rawVal.startsWith("file:")) {
        const fileName = rawVal.slice(5);
        await execEntry(false, fileName);
        return;
      }
      if (rawVal.startsWith("builtin:")) {
        const id = rawVal.slice(8);
        const proj = builtinProjects.find((p) => p.id === id);
        if (!proj) return;
        await stopExecution(true);
        const loadId = ++currentRunId;
        Logger.clear();
        Logger.log(`Loading built-in project: [${proj.lang}] ${proj.name}...`, "PROJECT");
        updateUI(true);
        try {
          const t0 = performance.now();
          const files = await Archive.loadProjectFiles(proj);
          if (loadId !== currentRunId) return;
          if (!files.length) throw new Error("No runnable files found in project.");
          projectFiles = files;
          activeBuiltinId = proj.id;
          const totalBytes = projectFiles.reduce((acc, f) => acc + getByteSize(f.content), 0);
          Logger.log(
            `Loaded ${projectFiles.length} file(s) (${(totalBytes / 1024).toFixed(2)} KB) in ${(performance.now() - t0).toFixed(0)}ms: ${projectFiles.map((f) => f.name).join(", ")}`,
            "PROJECT"
          );
          const entry = findDefaultEntry(projectFiles, proj.entry);
          syncUnifiedSelectors(entry);
          updateUI(false);
          await execEntry(false, entry);
        } catch (e) {
          if (loadId !== currentRunId) return;
          Logger.log(`Load error: ${e?.stack || e?.message || e}`, "ERR");
          DOM.logsDrawer.classList.remove("translate-y-full");
          updateUI(false);
        }
      }
    }

    async function handleUpload(fileList) {
      const rawFiles = [...(fileList || [])];
      if (!rawFiles.length) return;
      await stopExecution(true);
      const uploadId = ++currentRunId;
      Logger.clear();
      Logger.log(`Processing ${rawFiles.length} uploaded item(s)...`, "UPLOAD");
      updateUI(true);
      try {
        const t0 = performance.now();
        const parsed = await Archive.parseUploadedFiles(rawFiles);
        if (uploadId !== currentRunId) return;
        projectFiles = parsed;
        activeBuiltinId = "";
        if (!projectFiles.length) {
          syncUnifiedSelectors();
          return updateUI(false);
        }
        const totalBytes = projectFiles.reduce((acc, f) => acc + getByteSize(f.content), 0);
        const defaultEntry = findDefaultEntry(projectFiles);
        syncUnifiedSelectors(defaultEntry);
        updateUI(false);
        Logger.log(
          `Extracted ${projectFiles.length} workspace file(s) (${(totalBytes / 1024).toFixed(1)} KB) in ${(performance.now() - t0).toFixed(0)}ms: ${projectFiles.map((f) => f.name).join(", ")}`,
          "UPLOAD"
        );
        await execEntry(false, defaultEntry);
      } catch (e) {
        if (uploadId !== currentRunId) return;
        Logger.log(`Upload error: ${e?.stack || e?.message || e}`, "ERR");
        DOM.logsDrawer.classList.remove("translate-y-full");
        updateUI(false);
      }
    }

    async function refreshBuiltinList() {
      updateUI(true);
      try {
        const t0 = performance.now();
        builtinProjects = await Archive.discoverBuiltins();
        syncUnifiedSelectors(projectFiles.length ? getSelectedEntryName() : "");
        Logger.log(
          `Discovered ${builtinProjects.length} built-in project(s) in ${(performance.now() - t0).toFixed(0)}ms: ${builtinProjects.map((p) => `[${p.lang}] ${p.name}`).join(", ")}`,
          "SYS"
        );
      } catch (e) {
        Logger.log(`Failed scanning built-in projects: ${e.message || e}`, "ERR");
      } finally {
        updateUI(false);
      }
    }

    DOM.backBtn.onclick = collapseViewport;
    DOM.viewActiveBtn.onclick = expandViewport;
    DOM.fullscreenBtn.onclick = async () => {
      if (!document.fullscreenElement) await DOM.runnerViewport.requestFullscreen?.();
      else await document.exitFullscreen?.();
    };
    document.addEventListener("fullscreenchange", () => {
      const isFs = Boolean(document.fullscreenElement);
      DOM.fullscreenBtn.textContent = isFs ? "⤓ Exit Fullscreen" : "⛶ Fullscreen";
      Logger.log(`Viewport fullscreen ${isFs ? "enabled" : "exited"}`, "UI");
    });

    DOM.toggleLogsBtn.onclick = () => DOM.logsDrawer.classList.toggle("translate-y-full");
    DOM.closeLogsBtn.onclick = () => DOM.logsDrawer.classList.add("translate-y-full");
    DOM.clearBtn.onclick = () => { Logger.clear(); PythonRuntime.pyApi?.clearOverlay(); };

    DOM.fileInput.onchange = DOM.folderInput.onchange = async (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = "";
      await handleUpload(files);
    };

    DOM.builtinSelect.onchange = () => handleSelectionActivation(DOM.builtinSelect.value);
    DOM.loadBuiltinBtn.onclick = () => handleSelectionActivation(DOM.builtinSelect.value);
    DOM.refreshBuiltinBtn.onclick = () => refreshBuiltinList();

    DOM.entrySelect.onchange = () => handleSelectionActivation(DOM.entrySelect.value);
    DOM.runBtn.onclick = () => handleSelectionActivation(DOM.entrySelect.value);
    DOM.stopBtn.onclick = () => stopExecution(false);
    DOM.downloadBtn.onclick = () => execEntry(true);

    Logger.log(
      `Host environment ready (crossOriginIsolated=${Boolean(window.crossOriginIsolated)}, SharedArrayBuffer=${typeof SharedArrayBuffer !== "undefined"}, cores=${navigator.hardwareConcurrency || "n/a"})`,
      "ENV"
    );
    PythonRuntime.initIframeRuntime().catch(() => {});
    refreshBuiltinList();
  })();
  //#endregion
})();