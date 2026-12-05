<div align="center">

# 🎬 DriveFlin — Serverless Jellyfin on Cloudflare Workers & Google Drive

<p align="center">
  <img src="assets/banner-pt.webp" alt="DriveFlin Banner" width="100%">
</p>

[![Free & Open Source](https://img.shields.io/badge/Licen%C3%A7a-MIT%20(100%25_Grátis)-2ea44f?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](https://github.com/samucamg/DriveFlin)
[![Cloudflare Workers](https://img.shields.io/badge/Platform-Cloudflare_Workers-orange?style=for-the-badge&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Google Drive API v3](https://img.shields.io/badge/Storage-Google_Drive_v3-blue?style=for-the-badge&logo=googledrive&logoColor=white)](https://driveflin.org)
[![Cloudflare D1 & KV](https://img.shields.io/badge/Database-Cloudflare_D1_%2B_KV-blueviolet?style=for-the-badge&logo=sqlite&logoColor=white)](https://driveflin.org)
[![Jellyfin Clients](https://img.shields.io/badge/Streaming-Jellyfin_%26_Kodi_Compatible-F59E0B?style=for-the-badge&logo=jellyfin&logoColor=white)](https://jellyfin.org)

[🇧🇷 Português](README.md) · [🇺🇸 English](README-en.md)

[🚀 **Testar Simulador Interativo ao Vivo**](https://samucamg.github.io/DriveFlin/) · [🌐 Site Oficial](https://driveflin.org/) · [🔑 Gerador OAuth](https://generator.driveflin.org) · [🎬 Conhecer o CineStream (Edição Comercial com Telegram + Transcode + Equipe)](https://github.com/samucamg/CineStream)

</div>

---

## 📌 Visão Geral / Overview

> 🌐 **Site e Documentação Completa:** [https://driveflin.org](https://driveflin.org)  
> 🔑 **Gerador Automático de Conexão Google Drive:** [https://generator.driveflin.org](https://generator.driveflin.org)  
> 📖 **Guia Visual de Deploy:** [https://driveflin.org/deploy.php](https://driveflin.org/deploy.php)

**DriveFlin** é uma implementação completa e serverless do backend do **Jellyfin**, projetada para rodar nativamente sobre a infraestrutura global da **Cloudflare** (Workers + D1 SQL + KV + Assets) consumindo arquivos de mídia diretamente do **Google Drive** (Pessoal ou Shared/Team Drives).

Com o DriveFlin, você tem todos os recursos do ecossistema Jellyfin — interface web moderna com 3 temas próprios (**Órbita**, **Projetor** e **Aurora OLED**), busca inteligente de filmes e séries, metadados automáticos do TMDB, suporte a legendas e dual áudio, transmissão para Chromecast e recuperação de backups — com **custo zero de servidor** e alta disponibilidade mundial.

> ✨ **Quer testar os simuladores interativos** de arquitetura, OAuth, temas e player DirectPlay com cliques? Acesse o [Simulador Interativo ao Vivo no GitHub Pages](https://samucamg.github.io/DriveFlin/).

---

## 🏛️ Arquitetura & Como Funciona

O DriveFlin elimina a necessidade de VPS, Docker ou servidor dedicado, convertendo a rede de borda da Cloudflare em um servidor de mídia inteligente integrado à API do Google Drive.

<p align="center">
  <img src="assets/sims/architecture.svg" alt="DriveFlin Architecture Flow" width="100%">
</p>

| Componente | Descrição Técnica | Função no Ecossistema |
| :--- | :--- | :--- |
| **Cloudflare Workers (Hono)** | Servidor de borda serverless executando TypeScript em cent dados globais. | Roteamento da API do Jellyfin, streams HTTP Range e lógica de sincronização. |
| **Cloudflare D1 & KV** | Banco SQL SQLite ultrarrápido (D1) + armazenamento de chaves e variáveis (KV). | Indexação de bibliotecas, metadados de itens e credenciais de autenticação. |
| **Google Drive API v3** | Armazenamento principal de mídia (Personal & Shared/Team Drives). | Streaming direto de vídeos `.mp4`, `.mkv`, `.avi` e áudios `.mp3`, `.flac`. |
| **Rclone-Crypt (`@fyears/rclone-crypt`)** | Descriptografia nativa de nomes ofuscados ou criptografados via Rclone. | Leitura transparente de arquivos protegidos no Google Drive. |

---

## 🚀 Guia de Instalação e Deploy Rápido

O DriveFlin dispõe de um instalador interativo em Node.js para configurar o banco D1, variáveis e deploy na Cloudflare em minutos.

<p align="center">
  <img src="assets/sims/oauth-setup.svg" alt="OAuth e Setup Guiado" width="100%">
</p>

### Comandos de Instalação e Deploy:
```bash
# 1. Clone ou baixe o repositório do DriveFlin
git clone https://github.com/samucamg/DriveFlin.git
cd DriveFlin

# 2. Instale as dependências do projeto
npm install

# 3. Execute o instalador interativo para configurar o Cloudflare D1 e tokens
node installer/driveflin-setup.mjs

# 4. (Opcional) Teste localmente em desenvolvimento com wrangler
npm run dev

# 5. Faça o deploy em produção na Cloudflare Workers mantendo as variáveis intactas
npm run deploy
```

> 🔑 **Obtenha seu Refresh Token com segurança:** Visite o [Gerador OAuth Oficial](https://generator.driveflin.org) para autorizar sua conta Google Drive de forma privada e gerar o token de acesso.

---

## 🎨 Temas Nacionais e Customizações Visuais

O DriveFlin traz 3 temas exclusivos integrados na interface web do Jellyfin. Cada usuário pode alternar seu tema preferido com um clique na barra superior, e o administrador pode definir o padrão no painel `/setup`.

<p align="center">
  <img src="assets/sims/themes-preview.svg" alt="Comparativo de Temas: Aurora OLED, Órbita e Projetor" width="100%">
</p>

- 🌌 **Aurora OLED:** Tema escuro otimizado para telas OLED, com contrastes profundos e detalhes em verde neônio.
- 🪐 **Orbita:** Visual futurista inspirado em sistemas estelares, com paleta Ciano e Violeta em glassmorphism.
- 🎞️ **Projetor:** Estética clássica de cinema vintage com tons quentes e imersivos.

---

## 📺 Streaming DirectPlay 4K & Integração TMDB

Desfrute de reprodução nativa com alta performance, suporte a múltiplos fluxos e enriquecimento automático de metadados.

<p align="center">
  <img src="assets/sims/directplay-tmdb.svg" alt="DirectPlay 4K e Metadados TMDB" width="100%">
</p>

- ⚡ **Streaming DirectPlay HTTP Range:** Transmissão otimizada de arquivos pesados em 4K e 1080p com suporte a `206 Partial Content` e CORS aberto.
- 🎬 **Metadados Automáticos TMDB:** Identificação instantânea de sinopses, capas, cartazes, elenco e classificações indicativas.
- 👥 **Agrupamento de Versões (*MediaSources*):** Arquivos duplicados ou com múltiplas resoluções com o mesmo nome são reunidos em um único cartaz.
- ⏰ **Auto-Scan via Cron Triggers:** Sincronização periódica a cada hora (`0 * * * *`) para indexar novos arquivos adicionados ao Google Drive.
- 💾 **Sistema Duplo de Backup:** Exportação instantânea para a pasta `DriveFlin_Backups` no Google Drive e na tabela interna do D1.

---

## 🖼️ Galeria de Capturas de Tela e Interface

Explore o painel administrativo, telas de setup e os temas do DriveFlin:

<p align="center">
  <img src="assets/screenshots/painel.webp" alt="Painel Principal do DriveFlin" width="48%"/>
  <img src="assets/screenshots/setup.webp" alt="Tela de Setup e Configuração" width="48%"/>
</p>
<p align="center">
  <img src="assets/screenshots/login-aurora.webp" alt="Tema Aurora OLED" width="32%"/>
  <img src="assets/screenshots/login-orbita.webp" alt="Tema Órbita" width="32%"/>
  <img src="assets/screenshots/login-projetor.webp" alt="Tema Projetor" width="32%"/>
</p>

---

## ⚖️ Comparativo: DriveFlin × CineStream

| Recurso / Critério | 🌐 **DriveFlin** (Grátis / Open Source) | 🎬 **CineStream** (Edição Comercial com Instalação) |
| :--- | :--- | :--- |
| **Repositório & Site** | [GitHub (DriveFlin)](https://github.com/samucamg/DriveFlin) · [Site Oficial](https://driveflin.org/) | [Loja Comercial (CineStream)](https://tutoria.br5.com.br/produtos/cinestream) |
| **Licenciamento & Custo** | 100% Gratuito (Licença MIT / Open Source) | Licença comercial vitalícia + **Instalação Completa pela Equipe** |
| **Arquitetura & Hospedagem** | Serverless / Cloudflare Workers + D1 | Servidor próprio (VPS / Docker / Linux / Windows) |
| **Emulação Jellyfin** | Simulação/API Jellyfin para Google Drive | **Sim (Nativo completo)**: Smart TV, Android TV, Kodi, Apps oficiais |
| **Origens de Mídia** | Google Drive (Navegador) | **Telegram MTProto (fast-cache) + Google Drive + Pastas Locais** |
| **Transcodificação & Play** | DirectPlay nativo browser / apps compatíveis | **DirectPlay 4K (0% CPU) + Transcodificação Automática sob Demanda** |
| **Leitor de Livros** | E-books web | **Leitor EPUB/PDF com Voz TTS Neural** |
| **Automação & Painel** | Painel web simples (Uso pessoal / familiar) | **Painel Admin completo + Fila TMDB + Helper de IA + Assinaturas/PIX** |
| **Segurança & Licença** | Código aberto sem trava de domínio | Licença offline Ed25519 por domínio + Cofre AES-256-GCM |

👉 **Procurando uma solução 100% gratuita, open-source e serverless?** Continue utilizando o repositório do [DriveFlin no GitHub](https://github.com/samucamg/DriveFlin) ou visite o [Site Oficial do DriveFlin](https://driveflin.org/).  
👉 **Precisa do servidor de mídia profissional auto-hospedado para Smart TV, Telegram, alta performance e instalação executada por especialistas?** Conheça a [Edição Comercial do CineStream](https://github.com/samucamg/CineStream) e adquira em [tutoria.br5.com.br/produtos/cinestream](https://tutoria.br5.com.br/produtos/cinestream).

---

## 📞 Contato & Links Oficiais

- **🚀 Simulador Interativo ao Vivo:** [samucamg.github.io/DriveFlin/](https://samucamg.github.io/DriveFlin/)
- **🌐 Site Oficial e Documentação:** [driveflin.org](https://driveflin.org)
- **🔑 Gerador OAuth / Token:** [generator.driveflin.org](https://generator.driveflin.org)
- **🎬 Edição Comercial (CineStream):** [tutoria.br5.com.br/produtos/cinestream](https://tutoria.br5.com.br/produtos/cinestream)
- **📧 E-mail de Suporte:** `contato@br5.com.br` / `samuel@inglescurso.com.br`
- **Desenvolvido por:** Samuel de Sousa Santos.

> **Aviso Legal:** O DriveFlin é um software livre distribuído sob licença MIT. Não possuímos vínculo formal com a Jellyfin Project ou Google LLC.
