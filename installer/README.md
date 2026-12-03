# DriveFlin Auto-Installer

Instalador guiado que roda **no seu computador** e instala o DriveFlin na **sua** conta da Cloudflare.
Sem dependências npm: só o Node.js e o Git.

> **English summary:** a local, Zero-Trust installer. It runs on your computer, checks Node.js 18+ and Git,
> installs the project dependencies, opens the official Cloudflare login in your browser, asks for the
> Google Drive and TMDB settings (masked input), deploys with `npm run deploy` and writes those settings
> straight into your Worker's own KV (never on screen, on the command line, or as plain text in the
> Cloudflare variables panel), then checks that `/setup` answers.
> Use `--dry-run` to see every step without running anything, and `--lang en` for English messages.

---

## O que ele faz

1. Verifica **Node.js 18+** e **Git**.
2. Localiza o projeto DriveFlin (ou oferece clonar `https://github.com/samucamg/DriveFlin`).
3. Roda `npm install`.
4. Faz o login da Cloudflare pelo **navegador oficial** (`npx wrangler login`). O instalador nunca pede sua senha.
5. Pede os dados do Google Drive e do TMDB (entrada oculta para segredos).
6. Publica com `npm run deploy` (nunca `wrangler deploy` puro, que apaga variáveis). O deploy cria sozinho o
   banco D1 `jellyfin_db_prod` e o KV `DRIVEFLIN_CONFIG`; o próprio Worker cria as tabelas e o admin inicial.
7. Grava as configurações no KV do seu Worker (chave `config`, a mesma que o DriveFlin lê), mesclando com o que
   já existir. Os valores passam por um arquivo temporário com permissão 0600, apagado logo em seguida: **não
   aparecem na tela, nem na linha de comando, nem em texto no painel de variáveis da Cloudflare**, e qualquer
   caractere é aceito (inclusive na senha do Rclone).
8. Confere se `https://<seu-worker>.workers.dev/setup` responde.
9. Lembra de trocar a senha padrão e indica os vídeos de apoio.

## Requisitos

- **Node.js 18 ou superior** (https://nodejs.org, versão LTS).
- **Git** (https://git-scm.com).
- Conta gratuita na **Cloudflare** (https://dash.cloudflare.com).
- Credenciais do **Google Drive**: Client ID, Client Secret e Refresh Token (gere o token em https://generator.driveflin.org).
- Chave do **TMDB** é opcional: o DriveFlin já traz uma chave embutida.

## Uso

Coloque o `.zip` numa pasta, extraia e rode o atalho do seu sistema, dentro da pasta extraída.

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

**Linux e macOS:**
```sh
sh install.sh
```

Opções (valem para os dois atalhos e para `node driveflin-setup.mjs` direto):

| Opção | Efeito |
|---|---|
| `--name <nome>` | Nome do Worker (padrão: `driveflin`). Observação: se a sua conta **já tiver** um D1 chamado `jellyfin_db_prod`, o novo Worker usa esse mesmo banco (o binding é por nome). |
| `--values-file <arquivo.json>` | Lê as respostas de um JSON (`{"GDRIVE_CLIENT_ID": "...", ...}`) sem perguntar. O arquivo é seu; apague-o depois. |
| `--dry-run` | Mostra cada passo e comando **sem executar nada**, sem pedir dados e com valores fictícios. Termina com código 0. |
| `--dir <pasta>` | Pasta do clone do DriveFlin. Padrão: a pasta atual, se for o projeto. |
| `--lang pt\|en` | Idioma das mensagens. Padrão: `pt`. |
| `--help` | Mostra a ajuda. |

Ctrl+C cancela a qualquer momento e encerra os processos iniciados.

### Teste sem risco

```sh
node driveflin-setup.mjs --dry-run
```

## Segurança (Zero-Trust)

- **Nenhuma credencial sai do seu computador.** Os segredos vão direto do seu terminal para o seu Worker, pela ferramenta oficial da Cloudflare (`wrangler`).
- O valor de cada segredo é passado pela **entrada padrão (STDIN)**. Nunca aparece em argumento de linha de comando, não é gravado em arquivo e não é impresso.
- Entradas de segredo não são exibidas na tela enquanto você digita.
- O login é o **navegador oficial da Cloudflare**. Nenhuma senha passa pelo instalador.
- Nenhum `.env`, `.dev.vars` ou arquivo de credenciais é lido ou criado pelo instalador.
- O instalador não usa dependências de terceiros.

### Depois da instalação

Acesse `https://<seu-worker>.workers.dev/setup` e entre com `admin` / `admin`. **Troque a senha padrão imediatamente** (Painel > Usuários).

## Como o DriveFlin cria o banco

O Worker cria as tabelas e o usuário admin sozinho, no primeiro acesso. O deploy também cria o banco D1 `jellyfin_db_prod` e o KV `DRIVEFLIN_CONFIG` automaticamente. O instalador **não** executa `schema.sql`: esse arquivo faz `DROP TABLE` e está defasado em relação ao código.

## Vídeos de apoio

https://tutoria.br5.com.br/tutoriais

## Suporte

- Vídeos de apoio: https://tutoria.br5.com.br/tutoriais
- Documentação do DriveFlin: https://driveflin.org
- Problemas com o instalador: abra uma issue em https://github.com/samucamg/DriveFlin/issues ou fale com a equipe.
- Ao pedir ajuda, envie a mensagem de erro **sem** colar seus segredos (Client Secret, Refresh Token, chaves).

---

Licença do DriveFlin: MIT. Este instalador segue o mesmo repositório.
