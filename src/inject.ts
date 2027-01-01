// HTML injetado no index.html do Jellyfin Web servido por /web.
//
// Temas: os três temas do DriveFlin ficam em public/assets/themes/driveflin-themes.css
// e são escolhidos pelo atributo html[data-df-theme]. "padrao" = Jellyfin original.
// Ordem de escolha: preferência do aparelho (localStorage) > padrão do servidor (/setup).

export const THEMES = [
  { id: "orbita", name: "Órbita", desc: "Azul-noite e ciano (padrão DriveFlin)", swatch: "linear-gradient(135deg,#00d2ff,#7c3aed)" },
  { id: "projetor", name: "Projetor", desc: "Âmbar quente de sala de cinema", swatch: "linear-gradient(135deg,#ffb45a,#c2410c)" },
  { id: "aurora", name: "Aurora OLED", desc: "Preto puro e verde-aurora", swatch: "linear-gradient(135deg,#34e0a1,#1bc4c9)" },
  { id: "padrao", name: "Jellyfin original", desc: "Sem tema do DriveFlin", swatch: "#00a4dc" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "orbita";

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && THEMES.some((t) => t.id === v);
}

export function buildInjectScript(serverDefault: string): string {
  const def = isThemeId(serverDefault) ? serverDefault : DEFAULT_THEME;
  // JSON.stringify + troca de "<" impede fechar o <script> com dados.
  const themesJson = JSON.stringify(THEMES.map((t) => ({ id: t.id, name: t.name, desc: t.desc, swatch: t.swatch }))).replace(/</g, "\\u003c");
  return `
<link rel="stylesheet" href="/assets/themes/driveflin-themes.css?v=10">
<link rel="icon" type="image/svg+xml" href="/assets/brand/favicon.svg">
<link rel="apple-touch-icon" href="/assets/brand/touchicon.png">
<script>
(function () {
  var KEY = 'driveflin-theme';
  var THEMES = ${themesJson};
  var SERVER_DEFAULT = ${JSON.stringify(def)};
  function valid(id) { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return true; return false; }
  function current() {
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    return valid(saved) ? saved : SERVER_DEFAULT;
  }
  function apply(id) { document.documentElement.setAttribute('data-df-theme', id); }
  apply(current());

  function choose(id) {
    if (!valid(id)) return;
    try { localStorage.setItem(KEY, id); } catch (e) {}
    apply(id);
    renderMenu();
  }

  var menu = null;
  function renderMenu() {
    if (!menu) return;
    var cur = current();
    var html = '<div class="df-theme-title">Tema do DriveFlin</div>';
    for (var i = 0; i < THEMES.length; i++) {
      var t = THEMES[i];
      html += '<button type="button" role="menuitemradio" data-id="' + t.id + '" aria-checked="' + (t.id === cur) + '" title="' + t.desc + '">' +
        '<span class="df-swatch" style="background:' + t.swatch + '"></span><span>' + t.name + '</span><span class="df-check">&#10003;</span></button>';
    }
    menu.innerHTML = html;
  }
  function isOpen() { return !!menu && !menu.hidden; }
  function items() { return menu ? Array.prototype.slice.call(menu.querySelectorAll('button[data-id]')) : []; }
  function focusItem(list, idx) {
    if (!list.length) return;
    var n = ((idx % list.length) + list.length) % list.length;
    for (var i = 0; i < list.length; i++) list[i].setAttribute('tabindex', i === n ? '0' : '-1');
    list[n].focus();
  }
  function closeMenu(restoreFocus) {
    if (!menu) return;
    menu.hidden = true;
    var btn = document.getElementById('dfThemeButton');
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) btn.focus();
    }
  }
  // where: 'checked' (padrão), 'first' ou 'last'
  function openMenu(anchor, where) {
    if (!menu) {
      menu = document.createElement('div');
      menu.id = 'dfThemeMenu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', 'Tema do DriveFlin');
      menu.hidden = true;
      menu.addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-id]');
        if (b) { choose(b.getAttribute('data-id')); closeMenu(true); }
      });
      menu.addEventListener('keydown', function (ev) {
        var list = items();
        var idx = list.indexOf(document.activeElement);
        switch (ev.key) {
          case 'ArrowDown': ev.preventDefault(); focusItem(list, idx + 1); break;
          case 'ArrowUp': ev.preventDefault(); focusItem(list, idx < 0 ? list.length - 1 : idx - 1); break;
          case 'Home': ev.preventDefault(); focusItem(list, 0); break;
          case 'End': ev.preventDefault(); focusItem(list, list.length - 1); break;
          case 'Escape': ev.preventDefault(); ev.stopPropagation(); closeMenu(true); break;
          // Devolve o foco ao botão; o Tab segue dali para o próximo controle do cabeçalho.
          case 'Tab': closeMenu(true); break;
        }
      });
      document.body.appendChild(menu);
      document.addEventListener('click', function (ev) {
        if (isOpen() && !menu.contains(ev.target) && !ev.target.closest('#dfThemeButton')) closeMenu(false);
      }, true);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && isOpen()) closeMenu(menu.contains(document.activeElement));
      });
    }
    renderMenu();
    var r = anchor.getBoundingClientRect();
    menu.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    var w = menu.offsetWidth;
    menu.style.top = Math.round(r.bottom + 6) + 'px';
    menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(r.right - w))) + 'px';
    var list = items();
    var idx = 0;
    if (where === 'last') idx = list.length - 1;
    else if (where !== 'first') {
      for (var i = 0; i < list.length; i++) if (list[i].getAttribute('aria-checked') === 'true') idx = i;
    }
    focusItem(list, idx);
  }

  // Jellyfin 10.11 usa a barra nova (React/MUI); a .skinHeader antiga fica oculta.
  // Procura primeiro a barra MUI visível e cai na antiga se for a única visível.
  function findContainer() {
    var bar = document.querySelector('.MuiAppBar-root');
    if (bar) {
      var btns = bar.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].id !== 'dfThemeButton' && btns[i].getBoundingClientRect().width > 0) return btns[i].parentElement;
      }
    }
    var legacy = document.querySelector('.skinHeader .headerRight');
    if (legacy && legacy.getBoundingClientRect().width > 0) return legacy;
    return null;
  }

  function addButton() {
    var target = findContainer();
    if (!target) return;
    var btn = document.getElementById('dfThemeButton');
    if (btn && btn.parentElement === target) return;
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'dfThemeButton';
      btn.type = 'button';
      btn.className = 'df-theme-btn';
      btn.title = 'Tema do DriveFlin';
      btn.setAttribute('aria-label', 'Tema do DriveFlin');
      btn.setAttribute('aria-haspopup', 'menu');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', 'dfThemeMenu');
      // SVG próprio: independe da fonte de ícones do Jellyfin (que muda entre versões).
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r="1.2" fill="currentColor"/><circle cx="17.5" cy="10.5" r="1.2" fill="currentColor"/><circle cx="8.5" cy="7.5" r="1.2" fill="currentColor"/><circle cx="6.5" cy="12.5" r="1.2" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2"/></svg>';
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (isOpen()) closeMenu(false); else openMenu(btn, 'checked');
      });
      btn.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          openMenu(btn, ev.key === 'ArrowDown' ? 'first' : 'last');
        }
      });
    }
    target.insertBefore(btn, target.firstChild);
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; addButton(); }, 250);
  }
  function start() {
    addButton();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

(function () {
  var origDateParse = Date.parse;
  Date.parse = function (str) {
    if (!str || str === 'undefined' || str === 'null') return Date.now();
    var val = origDateParse.apply(this, arguments);
    return isNaN(val) ? Date.now() : val;
  };
})();

window.addEventListener('load', function () {
  setInterval(function () {
    var header = document.querySelector('.formDialogHeader');
    if (header && header.textContent.indexOf('Imagens') !== -1 && !document.querySelector('#customUrlUploader')) {
      var btn = document.createElement('button');
      btn.id = 'customUrlUploader';
      btn.className = 'emby-button raised-accent';
      btn.style.margin = '10px';
      btn.textContent = 'Upload por URL (DriveFlin)';
      btn.onclick = async function () {
        var url = prompt('Digite a URL da imagem:');
        if (!url) return;
        var match = window.location.hash.match(/id=([a-f0-9]+)/i) || window.location.hash.match(/\\/([a-f0-9]{32})/i);
        var itemId = match ? match[1] : null;
        if (itemId) {
          var res = await fetch('/Items/' + itemId + '/RemoteImages/Download?ImageUrl=' + encodeURIComponent(url) + '&Type=Primary', {
            method: 'POST',
            headers: { 'X-Emby-Token': window.ApiClient.accessToken() }
          });
          if (res.ok) {
            alert('Imagem atualizada com sucesso!');
            window.location.reload();
          } else {
            alert('Erro: ' + res.status);
          }
        } else {
          alert('Não foi possível determinar o Item ID da URL.');
        }
      };
      var content = document.querySelector('.formDialogContent');
      if (content) content.insertBefore(btn, content.firstChild);
    }
  }, 1000);
});

(function () {
  function applyWtvBrand() {
    document.title = 'WTV+';
    var logos = document.querySelectorAll('img[src*="logo.svg"], img[src*="logo.png"], .headerLogo, .pageTitleWithLogo img');
    for (var i = 0; i < logos.length; i++) {
      var el = logos[i];
      if (el.getAttribute('data-wtv-brand') === '1') continue;
      if (el.tagName === 'IMG') {
        el.setAttribute('data-wtv-brand', '1');
        el.src = '/assets/brand/wtv-logo.svg';
        el.alt = 'WTV+';
      } else {
        el.setAttribute('data-wtv-brand', '1');
        el.style.backgroundImage = 'url("/assets/brand/wtv-logo.svg")';
        el.style.backgroundRepeat = 'no-repeat';
        el.style.backgroundPosition = 'center';
        el.style.backgroundSize = 'contain';
        el.style.fontSize = '0';
        el.setAttribute('aria-label', 'WTV+');
      }
    }
    var labels = document.querySelectorAll('.headerLogoText, .pageTitle, .appName');
    for (var j = 0; j < labels.length; j++) {
      if (/jellyfin|driveflin/i.test(labels[j].textContent || '')) labels[j].textContent = 'WTV+';
    }
  }
  applyWtvBrand();
  if (document.body) new MutationObserver(applyWtvBrand).observe(document.body, {childList:true,subtree:true});
  window.addEventListener('load', applyWtvBrand);
})();

(function () {
  var TV_APK = 'https://github.com/wellington2050junior-dot/DriveFlin/releases/latest/download/WTV_PLUS_TV.apk';
  var MOBILE_APK = 'https://github.com/wellington2050junior-dot/DriveFlin/releases/latest/download/WTV_PLUS_CELULAR.apk';
  function addWtvDownloads() {
    var password = document.querySelector('input[type="password"]');
    if (!password || document.getElementById('wtv-download-center')) return;
    var host = password.closest('form') || password.closest('.manualLoginForm') ||
      password.closest('.visualLoginForm') || password.parentElement;
    if (!host) return;
    var panel = document.createElement('section');
    panel.id = 'wtv-download-center';
    panel.setAttribute('aria-label', 'Downloads dos aplicativos WTV+');
    panel.style.cssText = 'max-width:520px;margin:22px auto 12px;padding:18px;border:1px solid rgba(224,174,55,.55);border-radius:18px;background:linear-gradient(145deg,rgba(25,22,17,.96),rgba(5,5,6,.96));box-shadow:0 12px 36px rgba(0,0,0,.4);color:#fff;text-align:center;';
    panel.innerHTML =
      '<div style="font-weight:800;font-size:19px;letter-spacing:.04em;color:#f3c65b;margin-bottom:5px">WTV+ • APLICATIVOS</div>' +
      '<div style="font-size:13px;opacity:.8;margin-bottom:14px">Escolha seu aparelho para baixar e instalar</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">' +
      '<button type="button" data-wtv-download="tv" style="flex:1 1 180px;padding:13px 14px;border:0;border-radius:11px;background:linear-gradient(135deg,#f8d878,#b77916);color:#17120a;font-weight:800;cursor:pointer">📺 Baixar WTV+ para TV</button>' +
      '<button type="button" data-wtv-download="mobile" style="flex:1 1 180px;padding:13px 14px;border:0;border-radius:11px;background:linear-gradient(135deg,#f8d878,#b77916);color:#17120a;font-weight:800;cursor:pointer">📱 Baixar WTV+ para celular</button>' +
      '</div>' +
      '<div id="wtv-download-status" role="status" aria-live="polite" style="display:none;margin-top:14px;font-size:12px;color:#f8d878"></div>' +
      '<div style="font-size:11px;opacity:.65;margin-top:11px">Downloads diretos e seguros pelo GitHub.</div>';
    panel.addEventListener('click', function (ev) {
      var button = ev.target.closest('button[data-wtv-download]');
      if (!button) return;
      var kind = button.getAttribute('data-wtv-download');
      var url = kind === 'tv' ? TV_APK : MOBILE_APK;
      var label = kind === 'tv' ? 'WTV+ para TV' : 'WTV+ para celular';
      var status = panel.querySelector('#wtv-download-status');
      var buttons = panel.querySelectorAll('button[data-wtv-download]');
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].disabled = true;
        buttons[i].style.opacity = '.65';
        buttons[i].style.cursor = 'wait';
      }
      status.style.display = 'block';
      status.innerHTML = '<span style="display:inline-block;width:11px;height:11px;border:2px solid rgba(248,216,120,.35);border-top-color:#f8d878;border-radius:50%;vertical-align:-2px;margin-right:7px;animation:wtvDownloadSpin .8s linear infinite"></span>Preparando o download de ' + label + '…';
      var style = document.getElementById('wtv-download-spinner-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'wtv-download-spinner-style';
        style.textContent = '@keyframes wtvDownloadSpin{to{transform:rotate(360deg)}}';
        document.head.appendChild(style);
      }
      var link = document.createElement('a');
      link.href = url;
      link.download = kind === 'tv' ? 'WTV_PLUS_TV.apk' : 'WTV_PLUS_CELULAR.apk';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      status.textContent = 'Download solicitado. Acompanhe o progresso na área de downloads do seu aparelho.';
      for (var j = 0; j < buttons.length; j++) {
        buttons[j].disabled = false;
        buttons[j].style.opacity = '1';
        buttons[j].style.cursor = 'pointer';
      }
    });
    host.parentElement.insertBefore(panel, host.nextSibling);
  }
  function watch() {
    addWtvDownloads();
    if (document.body && !window.__wtvDownloadObserver) {
      window.__wtvDownloadObserver = new MutationObserver(addWtvDownloads);
      window.__wtvDownloadObserver.observe(document.body, {childList:true,subtree:true});
    }
  }
  watch();
  window.addEventListener('load', watch);
  setInterval(addWtvDownloads, 1500);
})();;
</script>
`;
}
