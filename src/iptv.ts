import type { Hono } from "hono";

type Ctx = any;
const TABLE = "IptvSources";

function esc(v: any): string {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string));
}

function safePlaylistUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
        host === "0.0.0.0" || host === "::1" || /^127\./.test(host) ||
        /^10\./.test(host) || /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host)) return null;
    return u;
  } catch { return null; }
}

async function ensureTable(db: D1Database) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS ${TABLE} (
    Id TEXT PRIMARY KEY, Name TEXT NOT NULL, Url TEXT NOT NULL,
    CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
  )`).run();
}

async function loadPlaylist(urlText: string): Promise<string> {
  const url = safePlaylistUrl(urlText);
  if (!url) throw new Error("URL M3U inválida. Use um endereço HTTP/HTTPS público, sem usuário e senha embutidos.");
  const response = await fetch(url.toString(), {
    headers: { Accept: "audio/x-mpegurl, application/vnd.apple.mpegurl, text/plain, */*" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("O provedor respondeu HTTP " + response.status);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > 5_000_000) throw new Error("A lista excede o limite de 5 MB.");
  const body = await response.text();
  if (new TextEncoder().encode(body).byteLength > 5_000_000) throw new Error("A lista excede o limite de 5 MB.");
  if (!body.trimStart().startsWith("#EXTM3U")) throw new Error("O endereço não retornou uma lista M3U válida.");
  return body;
}

function parseM3u(body: string, sourceId: string) {
  const lines = body.replace(/^\uFEFF/, "").split(/\r?\n/);
  const items: any[] = [];
  let meta = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) { meta = line; continue; }
    if (line.startsWith("#")) continue;
    if (!/^https?:\/\//i.test(line)) { meta = ""; continue; }
    const name = meta.includes(",") ? meta.slice(meta.lastIndexOf(",") + 1).trim() : "Canal " + (items.length + 1);
    const attr = (key: string) => {
      const m = meta.match(new RegExp("(?:^|\\s)" + key + '="([^"]*)"', "i"));
      return m ? m[1] : "";
    };
    const index = items.length;
    const id = sourceId + "_" + index;
    items.push({
      Name: name || "Canal " + (index + 1), Id: id, Number: index + 1,
      ChannelNumber: String(index + 1), IsFolder: false, Type: " TvChannel",
      MediaType: "Video", MediaSources: [{ Id: id, Name: name, Path: "/LiveTv/LiveStreamFiles/" + encodeURIComponent(id) + "/stream", Protocol: "Http", SupportsDirectPlay: true, SupportsDirectStream: true, SupportsTranscoding: false }],
      ImageTags: attr("tvg-logo") ? { Primary: attr("tvg-logo") } : {},
      ProviderIds: attr("tvg-id") ? { "TvgId": attr("tvg-id") } : {},
      ChannelName: name, TvgId: attr("tvg-id"), TvgLogo: attr("tvg-logo"),
      Group: attr("group-title") || "Outros", _streamUrl: line,
    });
    meta = "";
    if (items.length >= 5000) break;
  }
  return items;
}

export function registerIptvRoutes(app: Hono<any>) {
  app.get("/setup/iptv", async (c: Ctx) => {
    await ensureTable(c.env.DB);
    const { results } = await c.env.DB.prepare("SELECT Id, Name, CreatedAt FROM IptvSources ORDER BY Name").all();
    const rows = (results || []).map((r: any) => `<tr><td>${esc(r.Name)}</td><td>${esc(r.CreatedAt)}</td><td><form method="POST" action="/setup/iptv/delete"><input type="hidden" name="id" value="${esc(r.Id)}"><button class="danger">Excluir</button></form></td></tr>`).join("");
    return c.html(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IPTV — DriveFlin</title><style>:root{color-scheme:dark}body{margin:0;padding:24px;background:#090b14;color:#e8edf7;font:16px system-ui}main{max-width:900px;margin:auto}section{background:#11162a;border:1px solid #2c3552;border-radius:12px;padding:18px;margin:16px 0}input{display:block;width:100%;box-sizing:border-box;margin:10px 0;padding:12px;background:#090b14;color:white;border:1px solid #46516d;border-radius:8px}button{padding:10px 16px;background:#00d2ff;border:0;border-radius:8px;font-weight:700}.danger{background:#6b2930;color:white}small{color:#9fb0d0}table{width:100%;text-align:left}td,th{padding:10px;border-bottom:1px solid #2c3552}</style><main><h1>IPTV do DriveFlin</h1><p>Adicione uma lista M3U/M3U8 como no Jellyfin. Os canais serão carregados nas rotas de TV ao vivo.</p><section><h2>Adicionar provedor IPTV</h2><form method="POST" action="/setup/iptv/add"><input name="name" maxlength="100" placeholder="Nome (ex.: Minha IPTV)" required><input name="url" type="url" placeholder="https://provedor.exemplo/lista.m3u" required><button>Validar e adicionar lista</button></form><small>O endereço fica guardado no servidor e não é exibido nesta página. Não use links de terceiros sem autorização.</small></section><section><h2>Listas cadastradas (${(results || []).length})</h2><table><thead><tr><th>Nome</th><th>Cadastro</th><th>Ação</th></tr></thead><tbody>${rows || '<tr><td colspan="3">Nenhuma lista cadastrada.</td></tr>'}</tbody></table></section><p><a href="/setup" style="color:#00d2ff">Voltar ao painel</a></p></main></html>`);
  });

  app.post("/setup/iptv/add", async (c: Ctx) => {
    await ensureTable(c.env.DB);
    const body = await c.req.parseBody();
    const name = String(body.name || "").trim().slice(0, 100);
    const url = String(body.url || "").trim();
    if (!name || !safePlaylistUrl(url)) return c.text("Nome ou endereço M3U inválido.", 400);
    try {
      const playlist = await loadPlaylist(url);
      const channels = parseM3u(playlist, "preview");
      if (!channels.length) return c.text("A lista foi validada, mas não contém canais reconhecíveis.", 400);
      const id = "iptv_" + crypto.randomUUID().replace(/-/g, "");
      await c.env.DB.prepare("INSERT INTO IptvSources (Id, Name, Url) VALUES (?, ?, ?)").bind(id, name, url).run();
      return c.html(`<!doctype html><meta charset="utf-8"><p>Lista validada: ${channels.length} canais encontrados.</p><p><a href="/setup/iptv">Voltar ao IPTV</a></p>`);
    } catch (e: any) {
      return c.text("Não foi possível validar a lista: " + String(e?.message || e).slice(0, 250), 502);
    }
  });

  app.post("/setup/iptv/delete", async (c: Ctx) => {
    await ensureTable(c.env.DB);
    const body = await c.req.parseBody();
    await c.env.DB.prepare("DELETE FROM IptvSources WHERE Id = ?").bind(String(body.id || "")).run();
    return c.redirect("/setup/iptv");
  });

  const getChannels = async (c: Ctx) => {
    await ensureTable(c.env.DB);
    const { results } = await c.env.DB.prepare("SELECT Id, Name, Url FROM IptvSources ORDER BY Name").all();
    const items: any[] = [];
    for (const source of (results || []) as any[]) {
      try {
        const playlist = await loadPlaylist(String(source.Url));
        items.push(...parseM3u(playlist, String(source.Id)));
      } catch (e) { console.error("[iptv] playlist indisponível:", String(source.Name), String((e as any)?.message || e).slice(0, 160)); }
    }
    const start = Math.max(0, Number(c.req.query("StartIndex") || 0));
    const limit = Math.min(500, Math.max(1, Number(c.req.query("Limit") || 500)));
    const visible = items.slice(start, start + limit).map(({ _streamUrl, ...item }) => item);
    return c.json({ Items: visible, TotalRecordCount: items.length, StartIndex: start });
  };
  app.get("/LiveTv/Channels", getChannels);
  app.get("/LiveTv/Channels/ ಧ", getChannels);
  app.get("/LiveTv/Info", async (c: Ctx) => c.json({ IsEnabled: true, EnabledUsers: [], Services: [], TunerHosts: [] }));
  app.get("/LiveTv/Programs", (c: Ctx) => c.json({ Items: [], TotalRecordCount: 0, StartIndex: 0 }));
  app.get("/LiveTv/GuideInfo", (c: Ctx) => c.json({ Status: "Unavailable", ListingsProviderCount: 0 }));

  const stream = async (c: Ctx) => {
    await ensureTable(c.env.DB);
    const id = String(c.req.param("id") || "");
    const split = id.lastIndexOf("_");
    if (split < 1) return c.notFound();
    const sourceId = id.slice(0, split);
    const channelIndex = Number(id.slice(split + 1));
    if (!Number.isInteger(channelIndex) || channelIndex < 0) return c.notFound();
    const source: any = await c.env.DB.prepare("SELECT Url FROM IptvSources WHERE Id = ?").bind(sourceId).first();
    if (!source) return c.notFound();
    try {
      const playlist = await loadPlaylist(String(source.Url));
      const channel = parseM3u(playlist, sourceId)[channelIndex];
      if (!channel?._streamUrl) return c.notFound();
      return c.redirect(channel._streamUrl, 302);
    } catch (e: any) {
      return c.text("Canal indisponível: " + String(e?.message || e).slice(0, 160), 502);
    }
  };
  app.get("/LiveTv/LiveStreamFiles/:id/stream", stream);
  app.get("/LiveTv/LiveStreamFiles/:id/stream.m3u8", stream);
}
