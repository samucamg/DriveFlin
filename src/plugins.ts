/**
 * DriveFlin Plugin Manager — safe metadata-based extension registry.
 *
 * This manager deliberately does not execute JavaScript downloaded from plugin
 * repositories. External repositories publish JSON manifests only; executable
 * extensions require a reviewed, native adapter shipped with DriveFlin.
 */
type PluginDb = {
  prepare(sql: string): any;
};

const BUILTIN_REPOSITORIES: any[] = [];

function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch] as string));
}

function validId(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{1,79}$/i.test(value);
}

function safeManifestUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return null;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
    if (host.startsWith("[") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function ensurePluginTables(db: PluginDb): Promise<void> {
  await db.prepare(`CREATE TABLE IF NOT EXISTS PluginRepositories (
    Id TEXT PRIMARY KEY, Name TEXT NOT NULL, Url TEXT NOT NULL UNIQUE,
    AddedAt TEXT DEFAULT CURRENT_TIMESTAMP, LastChecked TEXT, Status TEXT DEFAULT 'pending'
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS PluginCatalog (
    Id TEXT PRIMARY KEY, RepositoryId TEXT NOT NULL, Name TEXT NOT NULL,
    Version TEXT NOT NULL, Description TEXT, Author TEXT, Homepage TEXT,
    Manifest TEXT NOT NULL, UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS InstalledPlugins (
    Id TEXT PRIMARY KEY, Name TEXT NOT NULL, Version TEXT NOT NULL,
    Description TEXT, Author TEXT, Source TEXT NOT NULL, Enabled INTEGER DEFAULT 1,
    InstalledAt TEXT DEFAULT CURRENT_TIMESTAMP, UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
    Manifest TEXT NOT NULL
  )`).run();
}

export function registerPluginRoutes(app: any): void {
  app.get("/setup/plugins", async (c: any) => {
    const db = c.env.DB;
    await ensurePluginTables(db);
    const [installed, catalog, repositories] = await Promise.all([
      db.prepare("SELECT * FROM InstalledPlugins ORDER BY Name").all(),
      db.prepare("SELECT * FROM PluginCatalog ORDER BY Name").all(),
      db.prepare("SELECT * FROM PluginRepositories ORDER BY Name").all(),
    ]);
    const installedRows = installed.results || [];
    const installedById = new Map(installedRows.map((p: any) => [p.Id, p]));
    const catalogRows = catalog.results || [];
    const repoRows = repositories.results || [];
    const rows = installedRows.map((p: any) => `<tr>
      <td><strong>${esc(p.Name)}</strong><small>${esc(p.Id)} · v${esc(p.Version)}</small></td>
      <td>${p.Enabled ? '<span class="state on">Ativo</span>' : '<span class="state">Desativado</span>'}</td>
      <td>${esc(p.Source)}</td><td class="actions">
        <form method="POST" action="/setup/plugins/toggle"><input type="hidden" name="id" value="${esc(p.Id)}"><input type="hidden" name="enabled" value="${p.Enabled ? "0" : "1"}"><button>${p.Enabled ? "Desativar" : "Ativar"}</button></form>
        <form method="POST" action="/setup/plugins/uninstall" onsubmit="return confirm('Desinstalar este plugin?')"><input type="hidden" name="id" value="${esc(p.Id)}"><button class="danger">Remover</button></form>
      </td></tr>`).join("");
    const catalogHtml = catalogRows.map((p: any) => { const installed: any = installedById.get(p.Id); const changed = !!installed && installed.Version !== p.Version; const action = installed ? (changed ? `<form method="POST" action="/setup/plugins/update"><input type="hidden" name="id" value="${esc(p.Id)}"><button>Atualizar para v${esc(p.Version)}</button></form>` : `<button disabled>Instalado · atualizado</button>`) : `<form method="POST" action="/setup/plugins/install"><input type="hidden" name="id" value="${esc(p.Id)}"><button>Instalar</button></form>`; return `<tr><td><strong>${esc(p.Name)}</strong><small>${esc(p.Id)} · v${esc(p.Version)} · ${esc(p.Author || "Autor não informado")}</small></td><td>${esc(p.Description || "Sem descrição.")}</td><td>${action}</td></tr>`; }).join("");
    const repoHtml = repoRows.map((r: any) => `<tr><td><strong>${esc(r.Name)}</strong><small>${esc(r.Url)}</small></td><td>${esc(r.Status || "pendente")}</td><td><form method="POST" action="/setup/plugins/refresh"><input type="hidden" name="id" value="${esc(r.Id)}"><button>Atualizar catálogo</button></form> <form method="POST" action="/setup/plugins/repository/remove"><input type="hidden" name="id" value="${esc(r.Id)}"><button class="danger">Remover</button></form></td></tr>`).join("");
    const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plugins · DriveFlin</title>
    <style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;padding:24px;background:#090b14;color:#e8edf7;font:15px system-ui;line-height:1.5}main{max-width:1050px;margin:auto}a{color:#6bdcff}h1{margin:0 0 8px}h2{margin:30px 0 10px;font-size:1.15rem}.muted,small{color:#9fb0d0}small{display:block;font-size:.82rem;overflow-wrap:anywhere}.panel{border:1px solid #26304b;border-radius:12px;padding:16px;margin:14px 0;background:#101629}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:11px;border-bottom:1px solid #26304b;vertical-align:middle}th{color:#9fb0d0}form.inline,.actions{display:flex;gap:8px;flex-wrap:wrap}input{min-width:220px;max-width:100%;padding:10px;background:#090f20;border:1px solid #34405e;border-radius:8px;color:white}button{padding:9px 13px;border:0;border-radius:8px;background:#00d2ff;color:#04121a;font-weight:700;cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}button.danger{background:transparent;color:#ff997c;border:1px solid #9c4a3b}.state{border:1px solid #59627a;border-radius:20px;padding:3px 9px}.state.on{color:#78e3ac;border-color:#39875c}@media(max-width:650px){body{padding:12px}.panel{overflow-x:auto}table{min-width:650px}form.inline input{width:100%}}</style><main>
    <p><a href="/setup">← Voltar ao Setup</a></p><h1>Gerenciador de Plugins</h1><p class="muted">Instale, ative, desative e remova extensões registradas. Repositórios externos fornecem manifestos JSON; código remoto nunca é executado diretamente pelo Worker.</p>
    <section class="panel"><h2>Plugins instalados (${installedRows.length})</h2><table><thead><tr><th>Plugin</th><th>Estado</th><th>Origem</th><th>Ações</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Nenhum plugin instalado.</td></tr>'}</tbody></table></section>
    <section class="panel"><h2>Catálogo disponível (${catalogRows.length})</h2><table><thead><tr><th>Plugin</th><th>Descrição</th><th>Ação</th></tr></thead><tbody>${catalogHtml || '<tr><td colspan="3">Nenhum plugin no catálogo. Adicione um repositório HTTPS e atualize o catálogo.</td></tr>'}</tbody></table></section>
    <section class="panel"><h2>Repositórios de plugins</h2><form class="inline" method="POST" action="/setup/plugins/refresh-all"><button>Atualizar todos os catálogos</button></form><form class="inline" method="POST" action="/setup/plugins/repository/add"><input name="name" placeholder="Nome do repositório" required maxlength="100"><input name="url" type="url" placeholder="https://exemplo.com/plugins.json" required><button>Adicionar repositório</button></form><table><thead><tr><th>Repositório</th><th>Status</th><th>Ações</th></tr></thead><tbody>${repoHtml || '<tr><td colspan="3">Nenhum repositório cadastrado.</td></tr>'}</tbody></table></section>
    <section class="panel"><strong>Segurança e compatibilidade</strong><p class="muted">Este primeiro núcleo gerencia instalação e estado dos plugins, mas não executa scripts baixados de terceiros. Para uma extensão executar funções no DriveFlin, ela precisa de um adaptador nativo revisado e incluído no código do projeto. Isso evita conceder acesso irrestrito ao Google Drive e às credenciais do servidor a um pacote externo.</p></section>
    </main></html>`;
    return c.html(html);
  });

  app.post("/setup/plugins/repository/add", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody();
    const name = String(body.name || "").trim().slice(0, 100);
    const url = safeManifestUrl(String(body.url || "").trim());
    if (!name || !url) return c.text("Informe nome e URL HTTPS pública válida.", 400);
    const id = "repo_" + Array.from(new TextEncoder().encode(url.toString())).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
    try { await db.prepare("INSERT INTO PluginRepositories (Id, Name, Url) VALUES (?, ?, ?)").bind(id, name, url.toString()).run(); }
    catch { return c.text("Repositório já cadastrado ou inválido.", 409); }
    return c.redirect("/setup/plugins");
  });


  app.post("/setup/plugins/refresh-all", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const result = await db.prepare("SELECT * FROM PluginRepositories ORDER BY Name").all();
    const repos = result.results || [];
    for (const repo of repos) {
      try {
        const url = safeManifestUrl(String(repo.Url || ""));
        if (!url) throw new Error("URL HTTPS inválida");
        const response = await fetch(url.toString(), { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const raw = await response.text();
        if (new TextEncoder().encode(raw).byteLength > 1000000) throw new Error("Manifesto excede 1 MB");
        const data: any = JSON.parse(raw);
        if (!Array.isArray(data.plugins) || data.plugins.length > 200) throw new Error("Manifesto inválido");
        await db.prepare("DELETE FROM PluginCatalog WHERE RepositoryId = ?").bind(repo.Id).run();
        for (const p of data.plugins) {
          const pid = String(p?.id || "").trim();
          const name = String(p?.name || "").trim();
          const version = String(p?.version || "").trim();
          if (!validId(pid) || !name || !version) continue;
          const manifest = JSON.stringify({ id: pid, name, version, description: String(p.description || "").slice(0, 1000), author: String(p.author || "").slice(0, 120), homepage: String(p.homepage || "").slice(0, 500), permissions: Array.isArray(p.permissions) ? p.permissions.slice(0, 20).map(String) : [] });
          await db.prepare("INSERT OR REPLACE INTO PluginCatalog (Id, RepositoryId, Name, Version, Description, Author, Homepage, Manifest, UpdatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)")
            .bind(pid, repo.Id, name.slice(0, 120), version.slice(0, 40), String(p.description || "").slice(0, 1000), String(p.author || "").slice(0, 120), String(p.homepage || "").slice(0, 500), manifest).run();
        }
        await db.prepare("UPDATE PluginRepositories SET LastChecked = CURRENT_TIMESTAMP, Status = ? WHERE Id = ?").bind("ok", repo.Id).run();
      } catch {
        await db.prepare("UPDATE PluginRepositories SET LastChecked = CURRENT_TIMESTAMP, Status = ? WHERE Id = ?").bind("erro", repo.Id).run();
      }
    }
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/repository/remove", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody(); const id = String(body.id || "");
    await db.prepare("DELETE FROM PluginCatalog WHERE RepositoryId = ?").bind(id).run();
    await db.prepare("DELETE FROM PluginRepositories WHERE Id = ?").bind(id).run();
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/refresh", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody(); const id = String(body.id || "");
    const repo: any = await db.prepare("SELECT * FROM PluginRepositories WHERE Id = ?").bind(id).first();
    if (!repo) return c.text("Repositório não encontrado.", 404);
    const url = safeManifestUrl(String(repo.Url));
    if (!url) return c.text("URL do repositório não é permitida.", 400);
    try {
      const response = await fetch(url.toString(), { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const declaredLength = Number(response.headers.get("content-length") || 0);
      if (declaredLength > 1_000_000) throw new Error("Manifesto excede 1 MB.");
      const rawManifest = await response.text();
      if (new TextEncoder().encode(rawManifest).byteLength > 1_000_000) throw new Error("Manifesto excede 1 MB.");
      const data: any = JSON.parse(rawManifest);
      if (!Array.isArray(data.plugins) || data.plugins.length > 200) throw new Error("Manifesto inválido: esperado plugins[] com até 200 itens.");
      await db.prepare("DELETE FROM PluginCatalog WHERE RepositoryId = ?").bind(id).run();
      for (const p of data.plugins) {
        const pid = String(p.id || "").trim(); const name = String(p.name || "").trim();
        const version = String(p.version || "").trim();
        if (!validId(pid) || !name || !version) continue;
        const manifest = JSON.stringify({ id: pid, name, version, description: String(p.description || "").slice(0, 1000), author: String(p.author || "").slice(0, 120), homepage: String(p.homepage || "").slice(0, 500), permissions: Array.isArray(p.permissions) ? p.permissions.slice(0, 20).map(String) : [] });
        await db.prepare("INSERT OR REPLACE INTO PluginCatalog (Id, RepositoryId, Name, Version, Description, Author, Homepage, Manifest, UpdatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)")
          .bind(pid, id, name.slice(0, 120), version.slice(0, 40), String(p.description || "").slice(0, 1000), String(p.author || "").slice(0, 120), String(p.homepage || "").slice(0, 500), manifest).run();
      }
      await db.prepare("UPDATE PluginRepositories SET LastChecked = CURRENT_TIMESTAMP, Status = 'ok' WHERE Id = ?").bind(id).run();
    } catch (error) {
      await db.prepare("UPDATE PluginRepositories SET LastChecked = CURRENT_TIMESTAMP, Status = 'erro' WHERE Id = ?").bind(id).run();
      return c.text("Falha ao atualizar catálogo: " + String(error).slice(0, 250), 502);
    }
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/install", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody(); const id = String(body.id || "");
    const p: any = await db.prepare("SELECT * FROM PluginCatalog WHERE Id = ?").bind(id).first();
    if (!p) return c.text("Plugin não encontrado no catálogo.", 404);
    await db.prepare("INSERT OR REPLACE INTO InstalledPlugins (Id, Name, Version, Description, Author, Source, Enabled, Manifest) VALUES (?, ?, ?, ?, ?, ?, 1, ?)")
      .bind(p.Id, p.Name, p.Version, p.Description, p.Author, p.RepositoryId, p.Manifest).run();
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/update", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody(); const id = String(body.id || "");
    const p: any = await db.prepare("SELECT * FROM PluginCatalog WHERE Id = ?").bind(id).first();
    if (!p) return c.text("Plugin não encontrado no catálogo.", 404);
    const installed: any = await db.prepare("SELECT Id FROM InstalledPlugins WHERE Id = ?").bind(id).first();
    if (!installed) return c.text("Plugin ainda não está instalado.", 409);
    await db.prepare("UPDATE InstalledPlugins SET Name = ?, Version = ?, Description = ?, Author = ?, Source = ?, Manifest = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?")
      .bind(p.Name, p.Version, p.Description, p.Author, p.RepositoryId, p.Manifest, id).run();
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/toggle", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody(); const id = String(body.id || "");
    const enabled = String(body.enabled) === "1" ? 1 : 0;
    await db.prepare("UPDATE InstalledPlugins SET Enabled = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?").bind(enabled, id).run();
    return c.redirect("/setup/plugins");
  });

  app.post("/setup/plugins/uninstall", async (c: any) => {
    const db = c.env.DB; await ensurePluginTables(db);
    const body = await c.req.parseBody();
    await db.prepare("DELETE FROM InstalledPlugins WHERE Id = ?").bind(String(body.id || "")).run();
    return c.redirect("/setup/plugins");
  });
}
