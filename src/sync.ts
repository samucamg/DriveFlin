import { GoogleDrive } from './gdrive';
import { Cipher } from '@fyears/rclone-crypt';
import { toValidUuid } from './index';

// Walk every nested folder in a series; pagination is handled by GoogleDrive.listFolder.
async function syncSeriesFolder(env: any, gdrive: any, rc: any, libraryId: string, seriesId: string, seriesFolderId: string, seenIds: string[]) {
  const rootSeasonId = `season_${seriesFolderId}_s1`;
  const queue: Array<{id:string; seasonId:string; seasonNumber:number}> = [{id:seriesFolderId, seasonId:rootSeasonId, seasonNumber:1}];
  const visited = new Set<string>();
  let pending: any[] = [];
  let queueIndex = 0;
  while (queueIndex < queue.length) {
    const current = queue[queueIndex++];
    if (visited.has(current.id)) continue;
    visited.add(current.id);
    const listing: any = await gdrive.listFolder(current.id);
    for (const item of (listing.files || [])) {
      const fileId = item.shortcutDetails?.targetId || item.id;
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType;
      let name = item.name;
      try { name = await rc.decryptFileName(item.name); } catch (e) {}
      if (mime === "application/vnd.google-apps.folder") {
        const match = name.match(/(?:^|[^a-z])(?:S|Season\s*|Temporada\s*)(\d+)/i);
        const seasonNumber = match ? parseInt(match[1], 10) : current.seasonNumber;
        const seasonId = match ? `season_${fileId}` : current.seasonId;
        if (match) {
          seenIds.push(seasonId);
          pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, FolderId, Uuid) VALUES (?, ?, ?, 'Season', ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, IndexNumber=excluded.IndexNumber, FolderId=excluded.FolderId, Uuid=excluded.Uuid").bind(seasonId, seriesId, libraryId, name, seasonNumber, fileId, toValidUuid(seasonId)));
        }
        queue.push({id:fileId, seasonId, seasonNumber});
        continue;
      }
      if (!/\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i.test(name)) continue;
      if (current.seasonId === rootSeasonId) {
        seenIds.push(rootSeasonId);
        pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, FolderId, Uuid) VALUES (?, ?, ?, 'Season', 'Season 1', 1, ?, ?) ON CONFLICT(Id) DO UPDATE SET FolderId=excluded.FolderId, Uuid=excluded.Uuid").bind(rootSeasonId, seriesId, libraryId, seriesFolderId, toValidUuid(rootSeasonId)));
      }
      const rowId = `ep_${fileId}`;
      seenIds.push(rowId);
      const ep = name.match(/(?:[Ss]\d+)?\s*[Ee](\d+)|\b\d+x(\d+)\b|\bEp[._\s]*(\d+)\b|(?:^|\D)(\d{1,3})\s*\./i);
      const epNumber = ep ? parseInt(ep[1] || ep[2] || ep[3] || ep[4], 10) : 1;
      pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, IndexNumber, ParentIndexNumber, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, 'Episode', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, IndexNumber=excluded.IndexNumber, ParentIndexNumber=excluded.ParentIndexNumber, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Size=excluded.Size, Uuid=excluded.Uuid").bind(rowId, current.seasonId, libraryId, name, epNumber, current.seasonNumber, fileId, item.name, item.size || 0, toValidUuid(rowId)));
      if (pending.length >= 50) { await env.DB.batch(pending); pending = []; }
    }
  }
  if (pending.length) await env.DB.batch(pending);
}

// Iterative traversal without a depth cap; visited IDs prevent circular shortcuts.
async function syncAllFilesInTree(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[], kind: "Movie" | "Audio") {
  const queue = [rootFolderId];
  const visited = new Set<string>();
  let pending: any[] = [];
  const extensions = kind === "Movie" ? /\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i : /\.(mp3|flac|m4a|ogg|wav|aac)$/i;
  const prefix = kind === "Movie" ? "movie_" : "audio_";
  let queueIndex = 0;
  while (queueIndex < queue.length) {
    const folderId = queue[queueIndex++];
    if (visited.has(folderId)) continue;
    visited.add(folderId);
    const listing: any = await gdrive.listFolder(folderId);
    for (const item of (listing.files || [])) {
      const fileId = item.shortcutDetails?.targetId || item.id;
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType;
      if (mime === "application/vnd.google-apps.folder") {
        if (!visited.has(fileId)) queue.push(fileId);
        continue;
      }
      let name = item.name;
      try { name = await rc.decryptFileName(item.name); } catch (e) {}
      if (!extensions.test(name)) continue;
      const rowId = prefix + fileId;
      seenIds.push(rowId);
      pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, Size=excluded.Size, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Uuid=excluded.Uuid").bind(rowId, libraryId, libraryId, kind, name, fileId, item.name, item.size || 0, toValidUuid(rowId)));
      if (pending.length >= 50) { await env.DB.batch(pending); pending = []; }
    }
  }
  if (pending.length) await env.DB.batch(pending);
}

// Indexa bibliotecas sem tipo reconhecido sem descartar conteúdo: vídeos e áudio em qualquer nível.
async function syncMixedMediaTree(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[]) {
  const queue = [rootFolderId];
  const visited = new Set<string>();
  const videoExt = /\.(mp4|mkv|avi|webm|m4v|mov|wmv|mpeg|mpg|m2ts)$/i;
  const audioExt = /\.(mp3|flac|m4a|ogg|wav|aac|opus|wma)$/i;
  let pending: any[] = [];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const folderId = queue[cursor];
    if (visited.has(folderId)) continue;
    visited.add(folderId);
    const listing: any = await gdrive.listFolder(folderId);
    for (const item of listing.files || []) {
      const fileId = item.shortcutDetails?.targetId || item.id;
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType || "";
      if (mime === "application/vnd.google-apps.folder") {
        if (!visited.has(fileId)) queue.push(fileId);
        continue;
      }
      let name = item.name || "";
      try { name = await rc.decryptFileName(name); } catch (e) {}
      const kind = mime.startsWith("audio/") || audioExt.test(name) ? "Audio"
        : (mime.startsWith("video/") || videoExt.test(name) ? "Movie" : null);
      if (!kind) continue;
      const rowId = (kind === "Audio" ? "audio_" : "movie_") + fileId;
      seenIds.push(rowId);
      pending.push(env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FileId, EncryptedName, Size, Uuid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, Size=excluded.Size, FileId=excluded.FileId, EncryptedName=excluded.EncryptedName, Uuid=excluded.Uuid").bind(rowId, libraryId, libraryId, kind, name, fileId, item.name, item.size || 0, toValidUuid(rowId)));
      if (pending.length >= 50) { await env.DB.batch(pending); pending = []; }
    }
  }
  if (pending.length) await env.DB.batch(pending);
}

// Discover series folders even when libraries contain arbitrary grouping folders (A-Z, genre, etc.).
async function syncTvLibrary(env: any, gdrive: any, rc: any, libraryId: string, rootFolderId: string, seenIds: string[]) {
  const queue = [rootFolderId];
  const visited = new Set<string>();
  let queueIndex = 0;
  while (queueIndex < queue.length) {
    const folderId = queue[queueIndex++];
    if (visited.has(folderId)) continue;
    visited.add(folderId);
    const listing: any = await gdrive.listFolder(folderId);
    const files = listing.files || [];
    const folders = files.filter((item: any) => (item.shortcutDetails?.targetMimeType || item.mimeType) === "application/vnd.google-apps.folder");
    let directVideos = false;
    for (const item of files) {
      const mime = item.shortcutDetails?.targetMimeType || item.mimeType || "";
      if (mime === "application/vnd.google-apps.folder") continue;
      let candidateName = item.name || "";
      try { candidateName = await rc.decryptFileName(candidateName); } catch (e) {}
      if (mime.startsWith("video/") || /\.(mp4|mkv|avi|webm|m4v|mov|wmv)$/i.test(candidateName)) { directVideos = true; break; }
    }
    let hasSeasonFolder = false;
    for (const item of folders) {
      let candidateName = item.name || "";
      try { candidateName = await rc.decryptFileName(candidateName); } catch (e) {}
      if (/^(?:S\d+|Season|Temporada)/i.test(candidateName)) { hasSeasonFolder = true; break; }
    }
    const isSeries = folderId !== rootFolderId && (directVideos || hasSeasonFolder);

    if (isSeries) {
      const folderMeta = await gdrive.getFile(folderId);
      let seriesName = folderMeta?.name || folderId;
      try { seriesName = await rc.decryptFileName(seriesName); } catch (e) {}
      const seriesId = `series_${folderId}`;
      seenIds.push(seriesId);
      await env.DB.prepare("INSERT INTO Items (Id, ParentId, LibraryId, Type, Name, FolderId, Uuid) VALUES (?, ?, ?, 'Series', ?, ?, ?) ON CONFLICT(Id) DO UPDATE SET Name=CASE WHEN Items.TmdbId IS NULL THEN excluded.Name ELSE Items.Name END, FolderId=excluded.FolderId, Uuid=excluded.Uuid").bind(seriesId, libraryId, libraryId, seriesName, folderId, toValidUuid(seriesId)).run();
      await syncSeriesFolder(env, gdrive, rc, libraryId, seriesId, folderId, seenIds);
      continue;
    }
    for (const child of folders) {
      const childId = child.shortcutDetails?.targetId || child.id;
      if (!visited.has(childId)) queue.push(childId);
    }
  }
}

export async function runSync(env: any) {
  const gdrive = new GoogleDrive(env);
  const rc = new Cipher('base32');
  rc.dirNameEncrypt = false;
  if (env.RCLONE_PASS) await rc.key(env.RCLONE_PASS, env.RCLONE_SALT || '');

  const { results: libraries } = await env.DB.prepare("SELECT * FROM Libraries ORDER BY Name").all();
  const summary: Array<{ libraryId: string; name: string; indexed: number; status: string }> = [];
  const failures: string[] = [];

  for (const lib of libraries || []) {
    const libraryId = String(lib.Id || "");
    const libraryName = String(lib.Name || libraryId || "Biblioteca");
    const libraryFolderId = String(lib.FolderId || "");
    if (!libraryId || !libraryFolderId) {
      failures.push(`${libraryName}: biblioteca sem ID ou pasta configurada`);
      continue;
    }
    if (libraryFolderId === "root" && gdrive.teamDriveId) {
      failures.push(`${libraryName}: pasta raiz ambígua com Shared Drive configurado; configure o ID exato da pasta`);
      continue;
    }

    try {
      const collectionType = String(lib.CollectionType || "").toLowerCase().replace(/[^a-z]/g, "");
      const normalizedName = libraryName.toLowerCase();
      const isTvLib = ["tvshows", "tvshow", "series", "shows"].includes(collectionType)
        || /serie|série|tv|show/.test(normalizedName);
      const isMovieLib = ["movies", "movie", "homevideos", "homevideo", "moviesandtv"].includes(collectionType)
        || /filme|movie|cinema|video/.test(normalizedName);
      const isMusicLib = ["music", "audio", "musicvideos"].includes(collectionType)
        || /musica|música|audio|áudio/.test(normalizedName);

      // Verifica acesso e paginação da pasta-raiz antes de alterar o catálogo.
      const topList: any = await gdrive.listFolder(libraryFolderId);
      if (!topList || !Array.isArray(topList.files)) {
        throw new Error("Google Drive não retornou uma listagem válida da pasta raiz");
      }
      const seenIds: string[] = [];

      if (isTvLib) {
        await syncTvLibrary(env, gdrive, rc, libraryId, libraryFolderId, seenIds);
      } else if (isMovieLib) {
        await syncAllFilesInTree(env, gdrive, rc, libraryId, libraryFolderId, seenIds, "Movie");
      } else if (isMusicLib) {
        await syncAllFilesInTree(env, gdrive, rc, libraryId, libraryFolderId, seenIds, "Audio");
      } else {
        // Tipos novos/desconhecidos não são ignorados: indexa vídeo e áudio recursivamente.
        await syncMixedMediaTree(env, gdrive, rc, libraryId, libraryFolderId, seenIds);
      }

      // Só remove registros antigos depois de uma varredura completa sem erro.
      const allLibItems: any = await env.DB.prepare("SELECT Id FROM Items WHERE LibraryId = ?").bind(libraryId).all();
      const seenSet = new Set(seenIds);
      const toDelete = (allLibItems.results || []).map((r: any) => r.Id).filter((id: string) => !seenSet.has(id));
      for (let i = 0; i < toDelete.length; i += 50) {
        const chunk = toDelete.slice(i, i + 50);
        const placeholders = chunk.map(() => '?').join(',');
        await env.DB.prepare(`DELETE FROM Items WHERE Id IN (${placeholders})`).bind(...chunk).run();
      }

      summary.push({ libraryId, name: libraryName, indexed: seenIds.length, status: "completed" });
      console.log(`[sync] Biblioteca concluída: ${libraryName}; ${seenIds.length} itens indexados`);
    } catch (err: any) {
      const message = String(err?.message || err || "erro desconhecido");
      failures.push(`${libraryName}: ${message}`);
      summary.push({ libraryId, name: libraryName, indexed: 0, status: "failed" });
      console.error(`[sync] Falha na biblioteca ${libraryName} (${libraryId}):`, err);
    }
  }

  if (failures.length) {
    throw new Error(`Sincronização incompleta: ${failures.length} biblioteca(s) falharam. ${failures.join(" | ")}`);
  }

  // Background TMDB Metadata Enrichment
  try {
    console.log("Running background TMDB metadata enrichment...");
    const { searchTmdb, getTmdbDetails } = await import('./tmdb');
    
    const missingMetadata = await env.DB.prepare("SELECT * FROM Items WHERE TmdbId IS NULL AND (Type = 'Movie' OR Type = 'Series') LIMIT 50").all();
    
    if (missingMetadata.results && missingMetadata.results.length > 0) {
      console.log(`Enriching ${missingMetadata.results.length} items with TMDB metadata...`);
      for (const row of missingMetadata.results) {
         const searchRes = await searchTmdb(env.TMDB_API_KEY, row.Name, row.Type);
         if (searchRes) {
            const tmdbDet = await getTmdbDetails(env.TMDB_API_KEY, searchRes.id, row.Type);
            if (tmdbDet) {
                const mediaInfoStr = JSON.stringify({
                  tmdb: {
                    id: tmdbDet.id,
                    title: tmdbDet.title,
                    overview: tmdbDet.overview,
                    tagline: tmdbDet.tagline,
                    genres: tmdbDet.genres,
                    people: tmdbDet.people,
                    studios: tmdbDet.studios,
                    voteAverage: tmdbDet.voteAverage,
                    releaseDate: tmdbDet.releaseDate,
                    posterPath: tmdbDet.posterPath,
                    backdropPath: tmdbDet.backdropPath,
                  }
                });
                
                await env.DB.prepare(`
                  UPDATE Items SET 
                    TmdbId = ?, 
                    PrimaryImageFileId = COALESCE(PrimaryImageFileId, ?), 
                    BackdropImageFileId = COALESCE(BackdropImageFileId, ?),
                    Overview = COALESCE(Overview, ?),
                    Name = ?,
                    MediaInfo = ?
                  WHERE Id = ?
                `).bind(
                  searchRes.id, 
                  tmdbDet.posterPath, 
                  tmdbDet.backdropPath, 
                  tmdbDet.overview,
                  tmdbDet.title || row.Name,
                  mediaInfoStr,
                  row.Id
                ).run();
            } else {
                // Fallback if details fail
                await env.DB.prepare("UPDATE Items SET TmdbId = ?, Name = ? WHERE Id = ?").bind(searchRes.id, searchRes.title || row.Name, row.Id).run();
            }
         } else {
            // Mark as searched so we don't retry every time in the next runs (could use a dummy TMDB ID like -1)
            await env.DB.prepare("UPDATE Items SET TmdbId = ? WHERE Id = ?").bind("-1", row.Id).run();
         }
      }
    }
  } catch (err) {
    console.error("Error auto-fetching TMDB metadata:", err);
  }

  return { success: failures.length === 0, libraries: summary, totalIndexed: summary.reduce((n, item) => n + item.indexed, 0) };
}
