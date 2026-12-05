<div align="center">

# 🎬 DriveFlin — Serverless Jellyfin on Cloudflare Workers & Google Drive

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/Portugu%C3%AAs-Brasil%20🇧🇷-2ea44f?style=for-the-badge" alt="Português (Brasil)"></a>
  <a href="README-en.md"><img src="https://img.shields.io/badge/English-USA%20🇺🇸-blue?style=for-the-badge" alt="English (US)"></a>
</p>

[![Open Source Edition](https://img.shields.io/badge/Edition-Open%20Source_Free-2EA44F?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](https://github.com/samucamg/DriveFlin)
[![Cloudflare Workers](https://img.shields.io/badge/Platform-Cloudflare%20Workers-orange?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Google Drive API](https://img.shields.io/badge/Storage-Google%20Drive-blue?style=for-the-badge&logo=googledrive&logoColor=white)](https://drive.google.com)
[![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare%20D1-blueviolet?style=for-the-badge&logo=sqlite&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Live Simulator](https://img.shields.io/badge/Simulator-Interactive_Live-FF5722?style=for-the-badge&logo=github&logoColor=white)](https://samucamg.github.io/DriveFlin/)

[🇧🇷 Português](README.md) · [🇺🇸 English](README-en.md)

[🚀 **Test Live Interactive Simulator**](https://samucamg.github.io/DriveFlin/) &nbsp;·&nbsp; [🌐 Official Website](https://driveflin.org/) &nbsp;·&nbsp; [🔑 OAuth Generator](https://generator.driveflin.org) &nbsp;·&nbsp; [🎬 Discover CineStream (Commercial Edition with Telegram + Transcode + Team)](https://github.com/samucamg/CineStream)

</div>

---

<p align="center">
  <img src="assets/brand/hero-driveflin.webp" alt="DriveFlin Cinematic Hero" width="100%">
</p>

## 🚀 What is DriveFlin?

**DriveFlin** is a complete, serverless backend implementation of **Jellyfin**, designed to run natively on **Cloudflare** global infrastructure (Workers + D1 SQL + Assets) streaming media files directly from **Google Drive** (Personal or Shared/Team Drives).

With DriveFlin, you get all features of the Jellyfin ecosystem — modern web interface with 3 custom themes (*Órbita*, *Projetor*, and *Aurora OLED*), smart movie and TV show search, automated TMDB metadata, subtitle and dual audio support, Chromecast casting, and backup recovery — with **zero server cost** and global high availability.

> ✨ **Want to test the interactive architecture, OAuth, themes, and DirectPlay simulator?** Visit the [Live Interactive Simulator on GitHub Pages](https://samucamg.github.io/DriveFlin/).

---

## 🏛️ Architecture & How It Works

DriveFlin acts as an optimized bridge between streaming clients and your files on Google Drive, delivering video and audio streams via exact HTTP Range requests (`206 Partial Content`) with built-in pagination and smart caching.

<p align="center">
  <img src="assets/sims/architecture.svg" alt="DriveFlin Architecture Overview" width="100%">
</p>

| Component | Technical Description | Client Support |
| :--- | :--- | :--- |
| **Jellyfin & Web Clients** | Official Jellyfin apps, Kodi, Android TV, LG/Samsung Smart TVs, and Web Browsers. | DirectPlay 4K / Direct Streaming |
| **DriveFlin Worker Core** | Hono TypeScript Worker on Cloudflare Workers, Jellyfin API routes, and authentication. | Zero cost / High availability |
| **Storage & Metadata** | **Google Drive API v3** (media streaming), **Cloudflare D1** (relational SQLite database), and **TMDB** (posters and synopses). | Hourly synchronization (Cron Trigger) |

---

## ✨ Key Features

- ⚡ **100% Serverless & Zero Cost**: No VPS, dedicated server, or 24/7 Docker required. Runs on Cloudflare's free tier.
- 📂 **Native Google Drive Integration**: Direct streaming of `.mp4`, `.mkv`, `.avi`, `.mp3`, and `.flac` files.
- 🗂️ **Panel Folder Navigation**: When creating or editing a library, browse Google Drive folders directly inside the Jellyfin UI.
- 🎬 **TMDB Metadata & Posters**: Automatic title identification, synopsis, release year, parental rating, and 1-click remote search.
- 👥 **Automatic Version Grouping**: Multiple files with the same name in a library are merged into a single poster with selectable *MediaSources*.
- 💾 **Dual Backup & Restore System**:
  - 1-click export of all tables (Libraries, Items, Playback Progress, and Settings).
  - Saves backups to your Google Drive `DriveFlin_Backups` folder and internal Cloudflare D1 table.
  - Instant restoration for effortless migration.
- 🎨 **3 Custom Themes + New Logo**: Órbita, Projetor, and Aurora OLED in Jellyfin Web. Each user picks their theme on their device, and the admin sets the default theme in `/setup`.
- 📺 **Chromecast & Smart TV Casting**: Compatible with the official Jellyfin Google Cast app (`F007D354`), `206 Partial Content` support, `Range` headers, and open CORS.
- 🔐 **Rclone-Crypt Filename Decryption**: Support for obfuscated or encrypted filenames via Rclone on Google Drive.
- ⏰ **Automatic Scheduled Tasks (Cron Trigger)**: Hourly periodic synchronization (`0 * * * *`) to index new files added to Google Drive.
- 🔑 **Built-in Google Drive Connection Generator**: Obtain your Refresh Token 100% securely and privately via [generator.driveflin.org](https://generator.driveflin.org).

---

## 🎨 Interactive Sims & Themes

DriveFlin brings 3 custom themes to the Jellyfin web interface. Each user picks theirs via the palette button at the top of the app.

<p align="center">
  <img src="assets/sims/themes-preview.svg" alt="DriveFlin Themes Simulation" width="100%">
</p>

<div align="center">
<table>
  <tr>
    <td width="33%" align="center"><img src="assets/screenshots/login-orbita.webp" alt="Órbita" width="100%"/><br/><strong>Órbita</strong><br/>Night-blue & cyan (default)</td>
    <td width="33%" align="center"><img src="assets/screenshots/login-projetor.webp" alt="Projetor" width="100%"/><br/><strong>Projetor</strong><br/>Warm amber, cinema room</td>
    <td width="33%" align="center"><img src="assets/screenshots/login-aurora.webp" alt="Aurora OLED" width="100%"/><br/><strong>Aurora OLED</strong><br/>Pure black & teal, OLED optimized</td>
  </tr>
</table>
</div>

---

## 🛠️ Installation & Cloudflare Deployment Guide

<p align="center">
  <img src="assets/sims/oauth-setup.svg" alt="OAuth Setup and Deployment" width="100%">
</p>

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/samucamg/DriveFlin.git
cd DriveFlin
npm install
```

### 2. Configure Wrangler & D1 Database
Edit `wrangler.toml` if needed and log in to Cloudflare:
```bash
npx wrangler login
```

### 3. Local Development
```bash
npm run dev
```

### 4. Production Deployment to Cloudflare Workers
```bash
npm run deploy
```
*Tip:* Uses `--keep-vars` to preserve credentials stored in the dashboard.

---

## 💎 Need More Features? Discover CineStream

If you need **Telegram channel integration with fast-cache**, local folders, automatic on-demand transcoding, e-book reader with TTS voice, commercial panel, and **full installation handled entirely by our technical team**, check out [CineStream](https://github.com/samucamg/CineStream).

- 🌐 **Plans & Acquisition:** [tutoria.br5.com.br/produtos/cinestream](https://tutoria.br5.com.br/produtos/cinestream)

---

## 📄 License

Distributed under the **MIT** License. See [LICENSE](LICENSE) for more details.
