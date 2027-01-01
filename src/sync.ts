import { GoogleDrive } from './gdrive';
import { Cipher } from '@fyears/rclone-crypt';
import { toValidUuid } from './index';

const FOLDER_MIME = "application/vnd.google-apps.folder";
// Lotes moderados: avançam mais pastas por execução sem tentar percorrer a biblioteca inteira numa única invocação.
// A fila persistente e o Cron do Worker retomam automaticamente o restante.
const WALK_BATCH = 5;
const SERIES_WALK_BATCH = 4;

async function durableWalk(env: any, jobKey: string, rootId: string, visit: (folderId: string, enqueue: (id: string) => Promise<void>) => Promise<void>): Promise<boolean> {
  const db = env.DB;
  await db.prepare("INSERT INTO SyncJobs (JobKey, Status, UpdatedAt) VALUES (?, 'running', unixepoch()) ON CONFLICT(JobKey) DO UPDATE SET Status=CASE WHEN SyncJobs.Status='completed' AND SyncJobs.UpdatedAt < unixepoch()-21600 THEN 'running' ELSE SyncJobs.Status END, UpdatedAt=CASE WHEN SyncJobs.Status='completed' AND SyncJobs.UpdatedAt < unixepoch()-21600 THEN unixepoch() ELSE SyncJobs.UpdatedAt END").bind(jobKey).run();
  const job = await db.prepare("SELECT Status, UpdatedAt FROM SyncJobs WHERE JobKey=?").bind(jobKey).first();
  // Evita revarrer bibliotecas concluídas a cada Cron horário. Após 6h, a fila é reaberta.
  if (job?.Status === "completed" && Number(job.UpdatedAt || 0) >= Math.floor(Date.now() / 1000) - 21600) return true;
  if (!job || job.Status === "running") {
    const count = await db.prepare("SELECT COUNT(*) AS n FROM SyncQueue WHERE JobKey=? AND Status IN ('pending','processing')").bind(jobKey).first();
    if (!count?.n) { await db.prepare("DELETE FROM SyncQueue WHERE JobKey=?").bind(jobKey).run(); await db.prepare("INSERT OR IGNORE INTO SyncQueue (JobKey, FolderId, Status, UpdatedAt) VALUES (?, ?, 'pending', unixepoch())").bind(jobKey, rootId).run(); }
  }
  // Recover a folder left in processing by a terminated Worker invocation.
  // Reabre rapidamente tarefas abandonadas por encerramento do Worker.
  await db.prepare("UPDATE SyncQueue SET Status='pending', UpdatedAt=unixepoch() WHERE JobKey=? AND Status='processing' AND UpdatedAt < unixepoch()-120").bind(jobKey).run();
  for (let i = 0; i < WALK_BATCH; i++) {
    const row = await db.prepare("SELECT FolderId FROM SyncQueue WHERE JobKey=? AND Status='pending' ORDER BY rowid LIMIT 1").bind(jobKey).first();
    if (!row?.FolderId) break;
    const folderId = String(row.FolderId);
    const claimed = await db.prepare("UPDATE SyncQueue SET Status='processing', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=? AND Status='pending' RETURNING FolderId").bind(jobKey, folderId).first();
    // Claim atômico: execuções concorrentes não processam a mesma pasta.
    if (!claimed?.FolderId) continue;
    console.log(`[sync] Processando pasta ${folderId} (${jobKey})`);
    const enqueue = async (childId: string) => {
      if (!childId) return;
      await db.prepare("INSERT OR IGNORE INTO SyncQueue (JobKey, FolderId, Status, UpdatedAt) VALUES (?, ?, 'pending', unixepoch())").bind(jobKey, childId).run();
    };
    try {
      await visit(folderId, enqueue);
      await db.prepare("UPDATE SyncQueue SET Status='done', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=?").bind(jobKey, folderId).run();
    } catch (error) {
      await db.prepare("UPDATE SyncQueue SET Status='pending', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=?").bind(jobKey, folderId).run();
      throw error;
    }
  }
  const remaining = await db.prepare("SELECT COUNT(*) AS n FROM SyncQueue WHERE JobKey=? AND Status IN ('pending','processing')").bind(jobKey).first();
  if (!remaining?.n) {
    await db.prepare("UPDATE SyncJobs SET Status='completed', UpdatedAt=unixepoch() WHERE JobKey=?").bind(jobKey).run();
    return true;
  }
  return false;
}

async function syncSeriesFolder(env: any, gdrive: any, rc: any, libraryId: string, seriesId: string, seriesFolderId: string, seenIds: string[]) {
  // A fila da série usa a mesma tabela durável, com tarefas JSON prefixadas.
  // Assim, temporadas e episódios sobrevivem a reinicializações e limites de execução.
  const jobKey = libraryId + ":Series:" + seriesFolderId;
  const rootSeasonId = "season_" + seriesFolderId + "_s1";
  const encodeTask = (task: { id: string; seasonId: string; seasonNumber: number }) =>
    "series:" + JSON.stringify(task);

  await env.DB.prepare(
    "INSERT INTO SyncJobs (JobKey, Status, UpdatedAt) VALUES (?, 'running', unixepoch()) " +
    "ON CONFLICT(JobKey) DO UPDATE SET Status=CASE WHEN SyncJobs.Status='completed' AND SyncJobs.UpdatedAt < unixepoch()-21600 THEN 'running' ELSE SyncJobs.Status END, " +
    "UpdatedAt=CASE WHEN SyncJobs.Status='completed' AND SyncJobs.UpdatedAt < unixepoch()-21600 THEN unixepoch() ELSE SyncJobs.UpdatedAt END"
  ).bind(jobKey).run();

  const job = await env.DB.prepare("SELECT Status, UpdatedAt FROM SyncJobs WHERE JobKey=?").bind(jobKey).first();
  // Temporadas/episódios concluídos aguardam a próxima janela de varredura incremental.
  if (job?.Status === "completed" && Number(job.UpdatedAt || 0) >= Math.floor(Date.now() / 1000) - 21600) return;
  if (!job || job.Status === "running") {
    const count = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM SyncQueue WHERE JobKey=? AND Status IN ('pending','processing')"
    ).bind(jobKey).first();
    if (!count?.n) {
      await env.DB.prepare("DELETE FROM SyncQueue WHERE JobKey=?").bind(jobKey).run();
      await env.DB.prepare(
        "INSERT OR IGNORE INTO SyncQueue (JobKey, FolderId, Status, UpdatedAt) VALUES (?, ?, 'pending', unixepoch())"
      ).bind(jobKey, encodeTask({ id: seriesFolderId, seasonId: rootSeasonId, seasonNumber: 1 })).run();
    }
  }

  // Retoma tarefas de série interrompidas após uma janela curta de segurança.
  await env.DB.prepare(
    "UPDATE SyncQueue SET Status='pending', UpdatedAt=unixepoch() WHERE JobKey=? AND Status='processing' AND UpdatedAt < unixepoch()-120"
  ).bind(jobKey).run();

  for (let i = 0; i < SERIES_WALK_BATCH; i++) {
    const row = await env.DB.prepare(
      "SELECT FolderId FROM SyncQueue WHERE JobKey=? AND Status='pending' ORDER BY rowid LIMIT 1"
    ).bind(jobKey).first();
    if (!row?.FolderId) break;

    const token = String(row.FolderId);
    let current: { id: string; seasonId: string; seasonNumber: number };
    try {
      if (!token.startsWith("series:")) throw new Error("Tarefa persistente de série inválida");
      current = JSON.parse(token.slice(7));
      if (!current.id || !current.seasonId || !Number.isFinite(current.seasonNumber)) {
        throw new Error("Metadados da tarefa de série incompletos");
      }
    } catch (error) {
      await env.DB.prepare(
        "UPDATE SyncQueue SET Status='pending', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=?"
      ).bind(jobKey, token).run();
      throw error;
    }

    const claimed = await env.DB.prepare(
      "UPDATE SyncQueue SET Status='processing', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=? AND Status='pending' RETURNING FolderId"
    ).bind(jobKey, token).first();
    // Uma única execução obtém a tarefa; outras deixam a fila intacta.
    if (!claimed?.FolderId) continue;

    const pending: any[] = [];
    const children: string[] = [];
    try {
      for await (const item of gdrive.iterateFolder(current.id)) {
        const fileId = item.shortcutDetails?.targetId || item.id;
        const mime = item.shortcutDetails?.targetMimeType || item.mimeType;
        let name = item.name || "";
        try { name = await rc.decryptFileName(name); } catch {}

        if (mime === FOLDER_MIME) {
          const match = name.match(/(?:^|[^a-z])(?:S|Season\s*|Temporada\s*)(\d+)/i);
          const seasonNumber = match ? parseInt(match[1], 10) : current.seasonNumber;
          const seasonId = match ? "season_" + fileId : current.seasonId;
          if (match) {
            seenIds.push(seasonId);
            pending.push(env.DB.prepare(
              "INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, FolderId, Uuid) VALUES (?, ?, ?, 'Season', ?, ?, ?, ?) " +
              "ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, IndexNumber=excluded.IndexNumber, FolderId=excluded.FolderId, Uuid=excluded.Uuid WHERE Items.Name IS NOT excluded.Name OR Items.IndexNumber IS NOT excluded.IndexNumber OR Items.FolderId IS NOT excluded.FolderId OR Items.Uuid IS NOT excluded.Uuid"
            ).bind(seasonId, seriesId, libraryId, name, seasonNumber, fileId, toValidUuid(seasonId)));
          }
          children.push(encodeTask({ id: fileId, seasonId, seasonNumber }));
          continue;
        }

        if (!/\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i.test(name)) continue;
        if (current.seasonId === rootSeasonId) {
          seenIds.push(rootSeasonId);
          pending.push(env.DB.prepare(
            "INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, FolderId, Uuid) VALUES (?, ?, ?, 'Season', 'Season 1', 1, ?, ?) " +
            "ON CONFLICT(Id) DO UPDATE SET FolderId=excluded.FolderId, Uuid=excluded.Uuid"
          ).bind(rootSeasonId, seriesId, libraryId, seriesFolderId, toValidUuid(rootSeasonId)));
        }

        const rowId = "ep_" + fileId;
        seenIds.push(rowId);
        const ep = name.match(/(?:[Ss]\d+)?\s*[Ee](\d+)|\b\d+x(\d+)\b|\bEp[._\s]*(\d+)\b|(?:^|\D)(\d{1,3})\s*\./i);
        const epNumber = ep ? parseInt(ep[1] || ep[2] || ep[3] || ep[4], 10) : 1;
        pending.push(env.DB.prepare(
          "INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, ParentIndexNumber, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, 'Episode', ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, IndexNumber=excluded.IndexNumber, ParentIndexNumber=excluded.ParentIndexNumber, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Size=excluded.Size, Uuid=excluded.Uuid WHERE Items.Name IS NOT excluded.Name OR Items.IndexNumber IS NOT excluded.IndexNumber OR Items.ParentIndexNumber IS NOT excluded.ParentIndexNumber OR Items.FileId IS NOT excluded.FileId OR Items.EncryptedName IS NOT excluded.EncryptedName OR Items.Size IS NOT excluded.Size OR Items.Uuid IS NOT excluded.Uuid"
        ).bind(rowId, current.seasonId, libraryId, name, epNumber, current.seasonNumber, fileId, item.name, item.size || 0, toValidUuid(rowId)));

        if (pending.length >= 50) {
          await env.DB.batch(pending.splice(0, pending.length));
        }
      }

      if (pending.length) await env.DB.batch(pending);
      for (const childToken of children) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO SyncQueue (JobKey, FolderId, Status, UpdatedAt) VALUES (?, ?, 'pending', unixepoch())"
        ).bind(jobKey, childToken).run();
      }
      await env.DB.prepare(
        "UPDATE SyncQueue SET Status='done', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=?"
      ).bind(jobKey, token).run();
    } catch (error) {
      await env.DB.prepare(
        "UPDATE SyncQueue SET Status='pending', UpdatedAt=unixepoch() WHERE JobKey=? AND FolderId=?"
      ).bind(jobKey, token).run();
      throw error;
    }
  }

  const remaining = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM SyncQueue WHERE JobKey=? AND Status IN ('pending','processing')"
  ).bind(jobKey).first();
  if (!remaining?.n) {
    await env.DB.prepare("UPDATE SyncJobs SET Status='completed', UpdatedAt=unixepoch() WHERE JobKey=?").bind(jobKey).run();
  }
}

async function syncAllFilesInTree(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[], kind: "Movie" | "Audio") {
  const extensions = kind === "Movie" ? /\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i : /\.(mp3|flac|m4a|ogg|wav|aac)$/i;
  const prefix = kind === "Movie" ? "movie_" : "audio_";
  return durableWalk(env, `${libraryId}:${kind}`, rootFolderId, async (folderId, enqueue) => {
    let pending: any[] = [];
    for await (const item of gdrive.iterateFolder(folderId)) {
      const fileId = item.shortcutDetails?.targetId || item.id;
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType;
      if (mime === FOLDER_MIME) { await enqueue(fileId); continue; }
      let name = item.name || "";
      try { name = await rc.decryptFileName(name); } catch {}
      if (!extensions.test(name)) continue;
      const rowId = prefix + fileId;
      seenIds.push(rowId);
      pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, Size=excluded.Size, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Uuid=excluded.Uuid WHERE Items.Name IS NOT excluded.Name OR Items.Size IS NOT excluded.Size OR Items.FileId IS NOT excluded.FileId OR Items.EncryptedName IS NOT excluded.EncryptedName OR Items.Uuid IS NOT excluded.Uuid").bind(rowId, libraryId, libraryId, kind, name, fileId, item.name, item.size || 0, toValidUuid(rowId)));
      if (pending.length >= 50) { await env.DB.batch(pending); pending = []; }
    }
    if (pending.length) await env.DB.batch(pending);
  });
}

async function syncMixedMediaTree(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[]) {
  const videoExt = /\.(mp4|mkv|avi|webm|m4v|mov|wmv|mpeg|mpg|m2ts)$/i;
  const audioExt = /\.(mp3|flac|m4a|ogg|wav|aac|opus|wma)$/i;
  return durableWalk(env, `${libraryId}:Mixed`, rootFolderId, async (folderId, enqueue) => {
    let pending: any[] = [];
    for await (const item of gdrive.iterateFolder(folderId)) {
      const fileId = item.shortcutDetails?.targetId || item.id;
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType || "";
      if (mime === FOLDER_MIME) { await enqueue(fileId); continue; }
      let name = item.name || "";
      try { name = await rc.decryptFileName(name); } catch {}
      const kind = mime.startsWith("audio/") || audioExt.test(name) ? "Audio" : (mime.startsWith("video/") || videoExt.test(name) ? "Movie" : null);
      if (!kind) continue;
      const rowId = (kind === "Audio" ? "audio_" : "movie_") + fileId;
      seenIds.push(rowId);
      pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, Size=excluded.Size, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Uuid=excluded.Uuid WHERE Items.Name IS NOT excluded.Name OR Items.Size IS NOT excluded.Size OR Items.FileId IS NOT excluded.FileId OR Items.EncryptedName IS NOT excluded.EncryptedName OR Items.Uuid IS NOT excluded.Uuid").bind(rowId, libraryId, libraryId, kind, name, fileId, item.name, item.size || 0, toValidUuid(rowId)));
      if (pending.length >= 50) { await env.DB.batch(pending); pending = []; }
    }
    if (pending.length) await env.DB.batch(pending);
  });
}

async function syncTvLibrary(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[]) {
  // Retoma primeiro as séries já descobertas em execuções anteriores.
  // A fila raiz da biblioteca pode estar concluída enquanto temporadas/episódios ainda aguardam.
  const activeSeries = await env.DB.prepare(
    "SELECT JobKey FROM SyncJobs WHERE JobKey LIKE ? AND Status='running' ORDER BY UpdatedAt LIMIT 3"
  ).bind(libraryId + ":Series:%").all();
  const seriesPrefix = libraryId + ":Series:";
  for (const row of activeSeries.results || []) {
    const folderId = String(row.JobKey || "").slice(seriesPrefix.length);
    if (!folderId) continue;
    await syncSeriesFolder(env, gdrive, rc, libraryId, "series_" + folderId, folderId, seenIds);
  }
  return durableWalk(env, `${libraryId}:TV`, rootFolderId, async (folderId, enqueue) => {
    const folders: any[] = [];
    let directVideos = false;
    let hasSeasonFolder = false;
    for await (const item of gdrive.iterateFolder(folderId)) {
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType || "";
      if (mime === FOLDER_MIME) {
        folders.push(item);
        let folderName = item.name || "";
        try { folderName = await rc.decryptFileName(folderName); } catch {}
        if (/^(?:S\d+|Season|Temporada)/i.test(folderName)) hasSeasonFolder = true;
      } else {
        let name = item.name || "";
        try { name = await rc.decryptFileName(name); } catch {}
        if (mime.startsWith("video/") || /\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i.test(name)) directVideos = true;
      }
    }
    const isSeries = folderId !== rootFolderId && (directVideos || hasSeasonFolder);
    if (isSeries) {
      const meta = await gdrive.getFile(folderId);
      let seriesName = meta?.name || folderId;
      try { seriesName = await rc.decryptFileName(seriesName); } catch {}
      const seriesId = `series_${folderId}`;
      seenIds.push(seriesId);
      await env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FolderId, Uuid) VALUES (?, ?, ?, 'Series', ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, FolderId=excluded.FolderId, Uuid=excluded.Uuid WHERE Items.Name IS NOT excluded.Name OR Items.FolderId IS NOT excluded.FolderId OR Items.Uuid IS NOT excluded.Uuid").bind(seriesId, libraryId, libraryId, seriesName, folderId, toValidUuid(seriesId)).run();
      await syncSeriesFolder(env, gdrive, rc, libraryId, seriesId, folderId, seenIds);
      return;
    }
    for (const child of folders) await enqueue(child.shortcutDetails?.targetId || child.id);
  });
}

export async function runSync(env: any) {
  const gdrive = new GoogleDrive(env);
  const rc = new Cipher('base32');
  rc.dirNameEncrypt = false;
  if (env.RCLONE_PASS) await rc.key(env.RCLONE_PASS, env.RCLONE_SALT || '');
  const { results: libraries } = await env.DB.prepare("SELECT * FROM Libraries ORDER BY Name").all();
  const summary: Array<{libraryId:string; name:string; indexed:number; status:string}> = [];
  const failures: string[] = [];

  for (const lib of libraries || []) {
    const libraryId = String(lib.Id || "");
    const libraryName = String(lib.Name || libraryId || "Biblioteca");
    const rootId = String(lib.FolderId || "");
    if (!libraryId || !rootId) { failures.push(`${libraryName}: biblioteca sem ID ou pasta configurada`); continue; }
    if (rootId === "root" && gdrive.teamDriveId) { failures.push(`${libraryName}: pasta raiz ambígua com Shared Drive; configure o ID exato`); continue; }
    try {
      const collectionType = String(lib.CollectionType || "").toLowerCase().replace(/[^a-z]/g, "");
      const normalizedName = libraryName.toLowerCase();
      const isTv = ["tvshows","tvshow","series","shows"].includes(collectionType) || /serie|série|tv|show/.test(normalizedName);
      const isMovie = ["movies","movie","homevideos","homevideo","moviesandtv"].includes(collectionType) || /filme|movie|cinema|video/.test(normalizedName);
      const isMusic = ["music","audio","musicvideos"].includes(collectionType) || /musica|música|audio|áudio/.test(normalizedName);
      const seen: string[] = [];
      let complete: boolean;
      if (isTv) complete = await syncTvLibrary(env, gdrive, rc, libraryId, rootId, seen);
      else if (isMovie) complete = await syncAllFilesInTree(env, gdrive, rc, libraryId, rootId, seen, "Movie");
      else if (isMusic) complete = await syncAllFilesInTree(env, gdrive, rc, libraryId, rootId, seen, "Audio");
      else complete = await syncMixedMediaTree(env, gdrive, rc, libraryId, rootId, seen);
      summary.push({libraryId, name:libraryName, indexed:seen.length, status:complete ? "completed" : "in_progress"});
    } catch (err: any) {
      const message = String(err?.message || err || "erro desconhecido");
      failures.push(`${libraryName}: ${message}`);
      summary.push({libraryId, name:libraryName, indexed:0, status:"failed"});
      console.error("[sync] Falha na biblioteca", libraryName, err);
    }
  }
  // Metadata enrichment remains best-effort and runs after durable folder work.
  try {
    const { searchTmdb, getTmdbDetails } = await import('./tmdb');
    const missing = await env.DB.prepare("SELECT * FROM Items WHERE TmdbId IS NULL AND (Type='Movie' OR Type='Series') LIMIT 5").all();
    for (const row of missing.results || []) {
      const search = await searchTmdb(env.TMDB_API_KEY, row.Name, row.Type);
      if (!search) {
        await env.DB.prepare("UPDATE Items SET TmdbId='-1' WHERE Id=?").bind(row.Id).run();
        continue;
      }
      const details = await getTmdbDetails(env.TMDB_API_KEY, search.id, row.Type);
      if (!details) {
        await env.DB.prepare("UPDATE Items SET TmdbId=?, Name=? WHERE Id=?").bind(search.id, search.title || row.Name, row.Id).run();
        continue;
      }
      const mediaInfo = JSON.stringify({tmdb:{
        id:details.id, title:details.title, overview:details.overview, tagline:details.tagline,
        genres:details.genres, people:details.people, studios:details.studios, voteAverage:details.voteAverage,
        releaseDate:details.releaseDate, posterPath:details.posterPath, backdropPath:details.backdropPath
      }});
      await env.DB.prepare("UPDATE Items SET TmdbId=?, PrimaryImageFileId=COALESCE(PrimaryImageFileId,?), BackdropImageFileId=COALESCE(BackdropImageFileId,?), Overview=COALESCE(Overview,?), Name=?, MediaInfo=? WHERE Id=?")
        .bind(search.id, details.posterPath, details.backdropPath, details.overview, details.title || row.Name, mediaInfo, row.Id).run();
    }
  } catch (error) {
    console.error("[sync] TMDB enrichment failed:", error);
  }
  if (failures.length) throw new Error(`Sincronização incompleta: ${failures.join(" | ")}`);
  return {success:true, libraries:summary, totalIndexed:summary.reduce((n,x)=>n+x.indexed,0)};
}
