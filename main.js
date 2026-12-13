/* Kami UI: barra de búsqueda / comandos en el centro y selector de fondo para Kami Theme. MIT. */
const { Plugin, PluginSettingTab, Setting, Notice, Platform, prepareFuzzySearch, setIcon } = require("obsidian");

const DEFAULTS = { modo: "buscar", fondo: "", fondoModo: "color", fondoColor: "", recientesComandos: [] };
const MAX = 12;

module.exports = class KamiUI extends Plugin {
  async onload() {
    this.cfg = Object.assign({}, DEFAULTS, await this.loadData());
    this.addSettingTab(new KamiUISettings(this.app, this));
    this.addCommand({ id: "enfocar-barra", name: "Enfocar la barra de búsqueda/comandos", callback: () => this.focusBar() });
    this.addCommand({ id: "alternar-modo", name: "Barra: alternar entre búsqueda y comando", callback: () => this.setModo(this.cfg.modo === "buscar" ? "comando" : "buscar") });
    this.addCommand({ id: "modo-capturas", name: "Modo capturas: cambiar textos por texto de ejemplo (para publicar capturas)", callback: () => this.alternarDemo() });
    this.addCommand({ id: "guardar-captura", name: "Guardar captura de la ventana (carpeta de la bóveda)", callback: () => this.guardarCaptura() });
    this.app.workspace.onLayoutReady(() => { this.mount(); this.aplicarFondo(); });
    this.registerEvent(this.app.workspace.on("layout-change", () => { this.mount(); this.estadoPaneles(); this.plegarPropiedades(); }));
    this.registerEvent(this.app.workspace.on("file-open", () => this.plegarLuego()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.plegarLuego()));
    this.registerDomEvent(document, "wheel", (e) => {
      const t = e.target instanceof Element ? e.target.closest(".mod-sidedock .workspace-tab-header-container-inner") : null;
      if (!t || t.scrollWidth <= t.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { t.scrollLeft += e.deltaY; e.preventDefault(); }
    }, { passive: false });
  }

  onunload() {
    this.apagarDemo();
    if (this.bar) this.bar.remove();
    document.body.classList.remove("kami-ui-barra", "kami-ui-fondo-liso");
    document.body.style.removeProperty("--kt-imagen");
    document.body.style.removeProperty("--kt-cielo");
  }

  save() { return this.saveData(this.cfg); }

  /* ---------- Modo capturas: texto de ejemplo en vez de tus notas ---------- */
  alternarDemo() {
    if (this.demo) { this.apagarDemo(); new Notice("Modo capturas apagado"); return; }
    this.demo = { orig: new WeakMap(), nodos: new Set() };
    const L = "lorem ipsum dolor sit amet nova luz mapa ciclo plan idea ruta base nube taller marco lista punto brisa campo tabla ritmo foco paso tema viaje clave ancla nodo".split(" ");
    const mapa = {};
    const palabra = (w) => {
      if (w.length < 2 || /\d/.test(w)) return w;
      const k = w.toLowerCase();
      if (!mapa[k]) { let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0; mapa[k] = L[h % L.length]; }
      let r = mapa[k];
      if (w[0] !== w[0].toLowerCase()) r = r[0].toUpperCase() + r.slice(1);
      return r;
    };
    const SEL = [".nav-folder-title-content", ".nav-file-title-content", ".workspace-tab-header-inner-title", ".view-header-breadcrumb", ".view-header-title-parent", ".inline-title",
      ".markdown-source-view .cm-line", ".markdown-preview-view :is(p,h1,h2,h3,h4,li,a)", ".bases-view :is(td,[role=gridcell],.bases-table-cell,.bases-cards-item)",
      ".workspace-leaf-content[data-type=outline] .tree-item-inner", ".metadata-property-value", ".multi-select-pill-content", ".tree-item-inner",
      ".callout-title-inner", ".internal-link", ".cm-hmd-internal-link", ".cm-link", "[class*=group-title]", ".cm-header", ".bases-view a", ".bases-view .internal-link"].join(",");
    const procesar = () => {
      document.querySelectorAll(SEL).forEach((el) => {
        if (el.closest(".kami-ui-bar,.modal,.menu,.vertical-tab-content")) return;
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) {
          const v = n.nodeValue;
          if (!v || !v.trim()) continue;
          const o = this.demo.orig.get(n);
          if (o && o.nuevo === v) continue;
          const nuevo = v.replace(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g, palabra);
          this.demo.orig.set(n, { orig: v, nuevo });
          this.demo.nodos.add(n);
          n.nodeValue = nuevo;
        }
      });
    };
    procesar();
    this.demo.mo = new MutationObserver(() => { clearTimeout(this.demo.t); this.demo.t = setTimeout(procesar, 120); });
    this.demo.mo.observe(document.body, { childList: true, subtree: true, characterData: false });
    try {
      this.app.workspace.getLeavesOfType("graph").concat(this.app.workspace.getLeavesOfType("localgraph")).forEach((l) => {
        const e = l.view.dataEngine; if (e && e.setOptions) e.setOptions({ textFadeMultiplier: -3 });
      });
    } catch (e) {}
    new Notice("Modo capturas activado: los textos de notas, carpetas y tablas se ven como texto de ejemplo");
  }

  apagarDemo() {
    if (!this.demo) return;
    this.demo.mo.disconnect();
    this.demo.nodos.forEach((n) => { const o = this.demo.orig.get(n); if (o && n.isConnected) n.nodeValue = o.orig; });
    this.demo = null;
  }

  async guardarCaptura() {
    /* Espera a que se cierre la paleta de comandos para que no salga en la captura */
    await new Promise((r) => setTimeout(r, 900));
    try {
      const remote = window.require("electron").remote;
      const img = await remote.getCurrentWindow().capturePage();
      const oscuro = document.body.classList.contains("theme-dark");
      const nombre = "captura-" + (oscuro ? "oscuro" : "claro") + ".png";
      const base = this.app.vault.adapter.getBasePath ? this.app.vault.adapter.getBasePath() : "";
      window.require("fs").writeFileSync(base + "/" + nombre, img.toPNG());
      new Notice("Captura guardada: " + nombre);
    } catch (e) {
      new Notice("No se pudo guardar la captura (" + (e && e.message ? e.message : e) + "). Usa Windows + Mayús + S.");
    }
  }

  /* Propiedades plegadas por defecto: solo la primera vez que se muestra cada nota en cada panel */
  plegarLuego() { [60, 250, 700, 1500].forEach((ms) => setTimeout(() => this.plegarPropiedades(), ms)); }

  plegarPropiedades() {
    this.app.workspace.iterateAllLeaves((leaf) => {
      const v = leaf.view;
      if (!v || v.getViewType() !== "markdown" || !v.file) return;
      const ed = v.metadataEditor;
      if (!ed || ed._ktPlegado) return;
      ed._ktPlegado = true;
      if (typeof ed.setCollapse === "function") { if (!ed.collapsed) ed.setCollapse(true); }
      else {
        const h = v.containerEl.querySelector(".metadata-container:not(.is-collapsed) .metadata-properties-heading");
        if (h) h.click();
      }
    });
  }

  /* ---------- Barra ---------- */
  mount() {
    if (Platform.isMobile) return;
    const root = this.app.workspace.rootSplit && this.app.workspace.rootSplit.containerEl;
    if (!root) return;
    /* La barra va dentro del primer grupo de pestañas del centro (arriba de la barra de pestañas) */
    const grupo = root.querySelector(".workspace-tabs");
    if (!grupo) return;
    if (this.bar && this.bar.parentElement === grupo && grupo.firstElementChild === this.bar) return;
    if (this.bar) this.bar.remove();

    const bar = createDiv({ cls: "kami-ui-bar" });
    this.btnIzq = bar.createEl("button", { cls: "kami-ui-panelbtn", attr: { type: "button", "aria-label": "Mostrar u ocultar el panel izquierdo" } });
    setIcon(this.btnIzq, "panel-left");
    this.btnIzq.addEventListener("click", () => { this.app.workspace.leftSplit.toggle(); setTimeout(() => this.estadoPaneles(), 250); });
    const campo = bar.createDiv({ cls: "kami-ui-field" });
    const sw = campo.createEl("button", { cls: "kami-ui-switch", attr: { role: "switch", type: "button" } });
    const icL = sw.createSpan({ cls: "kami-ui-sw-ic is-left" });
    setIcon(icL, "search");
    const icR = sw.createSpan({ cls: "kami-ui-sw-ic is-right" });
    setIcon(icR, "terminal");
    this.knob = sw.createSpan({ cls: "kami-ui-knob" });
    this.sw = sw;
    sw.addEventListener("click", () => this.setModo(this.cfg.modo === "buscar" ? "comando" : "buscar", true));

    this.input = campo.createEl("input", { cls: "kami-ui-input", attr: { type: "text", spellcheck: "false" } });
    this.btnDer = bar.createEl("button", { cls: "kami-ui-panelbtn", attr: { type: "button", "aria-label": "Mostrar u ocultar el panel derecho" } });
    setIcon(this.btnDer, "panel-right");
    this.btnDer.addEventListener("click", () => { this.app.workspace.rightSplit.toggle(); setTimeout(() => this.estadoPaneles(), 250); });
    this.lista = bar.createDiv({ cls: "kami-ui-results" });
    this.lista.hide();
    this.sel = 0; this.items = [];

    this.input.addEventListener("focus", () => this.refrescar());
    this.input.addEventListener("input", () => this.refrescar());
    this.input.addEventListener("blur", () => setTimeout(() => this.lista.hide(), 120));
    this.input.addEventListener("keydown", (e) => this.tecla(e));
    grupo.prepend(bar);
    document.body.classList.add("kami-ui-barra");
    this.bar = bar;
    this.setModo(this.cfg.modo);
    this.estadoPaneles();
  }

  setModo(modo, enfocar) {
    this.cfg.modo = modo;
    this.save();
    if (!this.bar) return;
    const cmd = modo === "comando";
    this.sw.toggleClass("is-on", cmd);
    this.sw.setAttribute("aria-checked", String(cmd));
    this.sw.setAttribute("aria-label", cmd ? "Modo comando (clic para buscar)" : "Modo búsqueda (clic para comandos)");
    this.knob.empty();
    setIcon(this.knob, cmd ? "terminal" : "search");
    this.input.placeholder = modo === "buscar" ? "Buscar notas por nombre…" : "Escribe un comando…";
    this.refrescar();
    if (enfocar) this.input.focus();
  }

  estadoPaneles() {
    if (!this.bar) return;
    this.btnIzq.toggleClass("is-open", !this.app.workspace.leftSplit.collapsed);
    this.btnDer.toggleClass("is-open", !this.app.workspace.rightSplit.collapsed);
  }

  focusBar() { if (this.input) { this.input.focus(); this.input.select(); } }

  tecla(e) {
    if (e.key === "Tab") { e.preventDefault(); this.setModo(this.cfg.modo === "buscar" ? "comando" : "buscar"); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); this.mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); this.mover(-1); }
    else if (e.key === "Enter") { e.preventDefault(); this.elegir(this.sel, e.ctrlKey || e.metaKey); }
    else if (e.key === "Escape") { this.input.value = ""; this.lista.hide(); this.input.blur(); }
  }

  mover(d) {
    if (!this.items.length) return;
    this.sel = (this.sel + d + this.items.length) % this.items.length;
    this.pintarSeleccion();
  }

  /* ---------- Resultados ---------- */
  refrescar() {
    if (!this.bar) return;
    const q = this.input.value.trim();
    this.items = this.cfg.modo === "comando" ? this.itemsComando(q) : this.itemsBuscar(q);
    this.sel = 0;
    this.lista.empty();
    if (document.activeElement !== this.input || !this.items.length) { this.lista.hide(); return; }
    this.items.forEach((it, i) => {
      const fila = this.lista.createDiv({ cls: "kami-ui-item" });
      fila.createSpan({ cls: "kami-ui-item-title", text: it.titulo });
      if (it.detalle) fila.createSpan({ cls: "kami-ui-item-detail", text: it.detalle });
      fila.addEventListener("mousedown", (ev) => { ev.preventDefault(); this.elegir(i, ev.ctrlKey || ev.metaKey); });
      fila.addEventListener("mousemove", () => { this.sel = i; this.pintarSeleccion(); });
    });
    this.lista.show();
    this.pintarSeleccion();
  }

  pintarSeleccion() {
    [...this.lista.children].forEach((el, i) => el.toggleClass("is-selected", i === this.sel));
    const el = this.lista.children[this.sel];
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }

  itemsComando(q) {
    const cmds = this.app.commands.listCommands();
    const hk = (id) => { try { return this.app.hotkeyManager.printHotkeyForCommand(id).join(", "); } catch (e) { return ""; } };
    let lista;
    if (!q) {
      const rec = this.cfg.recientesComandos.map((id) => cmds.find((c) => c.id === id)).filter(Boolean);
      lista = rec.length ? rec : cmds.slice(0, MAX);
    } else {
      const f = prepareFuzzySearch(q);
      lista = cmds.map((c) => ({ c, m: f(c.name) })).filter((x) => x.m).sort((a, b) => b.m.score - a.m.score).map((x) => x.c);
    }
    return lista.slice(0, MAX).map((c) => ({ titulo: c.name, detalle: hk(c.id), tipo: "cmd", id: c.id }));
  }

  itemsBuscar(q) {
    const files = this.app.vault.getFiles().filter((f) => !f.path.startsWith("."));
    let lista;
    if (!q) {
      const rec = this.app.workspace.getLastOpenFiles().map((p) => this.app.vault.getAbstractFileByPath(p)).filter((f) => f && f.extension);
      lista = rec;
    } else {
      const f = prepareFuzzySearch(q);
      lista = files.map((file) => ({ file, m: f(file.path) })).filter((x) => x.m).sort((a, b) => b.m.score - a.m.score).map((x) => x.file);
    }
    const out = lista.slice(0, MAX).map((f) => ({ titulo: f.basename, detalle: f.parent && f.parent.path !== "/" ? f.parent.path : "", tipo: "file", file: f }));
    if (q) out.push({ titulo: "Buscar «" + q + "» en el contenido de todas las notas", detalle: "", tipo: "texto", q });
    return out;
  }

  elegir(i, nuevaPestana) {
    const it = this.items[i];
    if (!it) return;
    this.lista.hide();
    this.input.value = "";
    this.input.blur();
    if (it.tipo === "cmd") {
      this.cfg.recientesComandos = [it.id, ...this.cfg.recientesComandos.filter((x) => x !== it.id)].slice(0, 8);
      this.save();
      setTimeout(() => this.app.commands.executeCommandById(it.id), 0);
    } else if (it.tipo === "file") {
      this.app.workspace.getLeaf(nuevaPestana ? "tab" : false).openFile(it.file);
    } else if (it.tipo === "texto") {
      const gs = this.app.internalPlugins.getPluginById("global-search");
      if (gs && gs.instance) gs.instance.openGlobalSearch(it.q);
      else new Notice("Activa el plugin Búsqueda para buscar en el contenido.");
    }
  }

  /* ---------- Fondo ---------- */
  aplicarFondo() {
    const st = document.body.style;
    const usarImagen = this.cfg.fondoModo === "imagen" && this.cfg.fondo;
    if (usarImagen) {
      const url = this.app.vault.adapter.getResourcePath(this.cfg.fondo);
      st.setProperty("--kt-imagen", 'url("' + url + '")');
    } else if (this.cfg.fondoModo === "color" && this.cfg.fondoColor) {
      /* Color liso: anula también la imagen que haya puesto Style Settings */
      st.setProperty("--kt-imagen", "none");
    } else {
      st.removeProperty("--kt-imagen");
    }
    const liso = !usarImagen && this.cfg.fondoModo === "color" && !!this.cfg.fondoColor;
    document.body.classList.toggle("kami-ui-fondo-liso", liso);
    if (liso) st.setProperty("--kt-cielo", this.cfg.fondoColor);
    else st.removeProperty("--kt-cielo");
  }

  async guardarFondo(file) {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const dir = this.manifest.dir;
    const destino = dir + "/fondo." + ext;
    for (const e of ["jpg", "jpeg", "png", "webp", "gif", "avif"]) {
      const p = dir + "/fondo." + e;
      if (await this.app.vault.adapter.exists(p)) await this.app.vault.adapter.remove(p);
    }
    await this.app.vault.adapter.writeBinary(destino, await file.arrayBuffer());
    this.cfg.fondo = destino;
    this.cfg.fondoModo = "imagen";
    await this.save();
    this.aplicarFondo();
  }

  async quitarFondo() {
    if (this.cfg.fondo && (await this.app.vault.adapter.exists(this.cfg.fondo))) await this.app.vault.adapter.remove(this.cfg.fondo);
    this.cfg.fondo = "";
    this.cfg.fondoModo = "color";
    await this.save();
    this.aplicarFondo();
  }
};

class KamiUISettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const p = this.plugin;

    new Setting(containerEl).setName("Barra superior").setHeading();
    new Setting(containerEl)
      .setName("Modo al abrir")
      .setDesc("Buscar notas por nombre, o ejecutar comandos. También se cambia con Tab dentro de la barra.")
      .addDropdown((d) => d.addOption("buscar", "Buscar").addOption("comando", "Comando").setValue(p.cfg.modo).onChange((v) => p.setModo(v)));
    new Setting(containerEl)
      .setName("Atajo")
      .setDesc("Asigna una tecla al comando «Kami UI: Enfocar la barra de búsqueda/comandos» en Ajustes → Teclas rápidas.");

    new Setting(containerEl).setName("Fondo").setHeading();
    new Setting(containerEl)
      .setName("Tipo de fondo")
      .setDesc("Un color liso o una imagen. Se ve detrás de las tarjetas (más margen entre tarjetas = más fondo a la vista).")
      .addDropdown((d) =>
        d.addOption("color", "Color").addOption("imagen", "Imagen").setValue(p.cfg.fondoModo).onChange(async (v) => {
          p.cfg.fondoModo = v;
          await p.save();
          p.aplicarFondo();
          this.display();
        })
      );

    if (p.cfg.fondoModo === "color") {
      new Setting(containerEl)
        .setName("Color de fondo")
        .setDesc("Vacío = el color de Style Settings.")
        .addColorPicker((c) => c.setValue(p.cfg.fondoColor || "#07060b").onChange(async (v) => { p.cfg.fondoColor = v; await p.save(); p.aplicarFondo(); }))
        .addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip("Restablecer").onClick(async () => { p.cfg.fondoColor = ""; await p.save(); p.aplicarFondo(); this.display(); }));
    } else {
      const fila = new Setting(containerEl)
        .setName("Imagen de fondo")
        .setDesc(p.cfg.fondo ? "Imagen actual guardada dentro del plugin." : "Aún no hay imagen: elige un archivo.");
      const input = createEl("input", { attr: { type: "file", accept: "image/*" } });
      input.style.display = "none";
      input.addEventListener("change", async () => {
        const f = input.files && input.files[0];
        if (!f) return;
        try { await p.guardarFondo(f); new Notice("Fondo aplicado."); this.display(); }
        catch (e) { console.error(e); new Notice("No se pudo guardar la imagen: " + e.message); }
      });
      fila.controlEl.appendChild(input);
      fila.addButton((b) => b.setButtonText("Elegir imagen…").setCta().onClick(() => input.click()));
      if (p.cfg.fondo) fila.addButton((b) => b.setButtonText("Quitar").onClick(async () => { await p.quitarFondo(); this.display(); }));
    }
  }
}
