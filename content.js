'use strict';

(() => {
  const SETTINGS_KEY = 'eh_settings';

  const DEFAULT_CONTENT_SETTINGS = {
    settingsVersion: 3,
    enableShortcutCopy: true,
    enableMirrorRedirect: false,
    enableExCookieManager: true,
    autoRedirectUnavailableToEx: true,
    enableFavCompactArchiver: true,
    enableGalleryTitleCopy: true,
    galleryTitleCopyMode: 'titles_only',
    galleryTitleConvertUrl: true,
    copyTargetDomain: 'exhentai.org',
    mirrorDomain: '',
    mirrorCopyTarget: 'exhentai.org',
    copyDedupWindowMs: 400,
    toastDurationMs: 3200,
    toastErrorDurationMs: 7000,
    customShortcut: {
      altKey: true,
      ctrlKey: false,
      shiftKey: false,
      metaKey: false,
      code: 'KeyC',
      key: 'c',
      label: 'Alt + C'
    }
  };

  let currentSettings = { ...DEFAULT_CONTENT_SETTINGS };
  let settingsLoaded = false;
  let pageCheckExecuted = false;

  function normalizeDomain(input) {
    if (!input || typeof input !== 'string') return '';
    return input
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split('?')[0]
      .split('#')[0]
      .replace(/:\d+$/, '')
      .replace(/\.+$/, '');
  }

  function classifyHost(hostname, settings) {
    if (!hostname || typeof hostname !== 'string') return null;
    const host = hostname.toLowerCase();
    if (host === 'e-hentai.org' || host === 'www.e-hentai.org') return 'e-hentai';
    if (host === 'exhentai.org' || host === 'www.exhentai.org') return 'exhentai';
    const mirror = normalizeDomain(settings && settings.mirrorDomain);
    if (mirror && host === mirror) return 'mirror';
    return null;
  }

  function convertUrlForCopy(rawUrl, settings) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    let url;
    try {
      url = new URL(rawUrl.trim());
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const kind = classifyHost(url.hostname, settings);
    if (!kind) return null;

    const currentHost = url.hostname.toLowerCase();
    const copyMode =
      settings && ['exhentai.org', 'e-hentai.org', 'swap'].includes(settings.copyTargetDomain)
        ? settings.copyTargetDomain
        : 'exhentai.org';

    let targetHost = '';
    let unchanged = false;

    if (copyMode === 'exhentai.org') {
      targetHost = 'exhentai.org';
      unchanged = kind === 'exhentai' && currentHost === 'exhentai.org' && url.protocol === 'https:';
    } else if (copyMode === 'e-hentai.org') {
      targetHost = 'e-hentai.org';
      unchanged = kind === 'e-hentai' && currentHost === 'e-hentai.org' && url.protocol === 'https:';
    } else {
      if (kind === 'e-hentai') {
        targetHost = 'exhentai.org';
      } else if (kind === 'exhentai') {
        targetHost = 'e-hentai.org';
      } else if (kind === 'mirror') {
        targetHost =
          settings && settings.mirrorCopyTarget === 'e-hentai.org'
            ? 'e-hentai.org'
            : 'exhentai.org';
      }
    }

    if (!targetHost) return null;
    url.protocol = 'https:';
    url.hostname = targetHost;
    url.port = '';

    return {
      originalUrl: rawUrl,
      convertedUrl: url.toString(),
      sourceKind: kind,
      targetHost,
      unchanged
    };
  }

  function isPlainCopyShortcut(shortcut) {
    if (!shortcut) return false;
    const keyMatch =
      shortcut.code === 'KeyC' ||
      (typeof shortcut.key === 'string' && shortcut.key.toLowerCase() === 'c');
    return (
      keyMatch &&
      !shortcut.altKey &&
      !shortcut.shiftKey &&
      (Boolean(shortcut.ctrlKey) !== Boolean(shortcut.metaKey))
    );
  }

  function matchesShortcut(event, shortcut) {
    if (!event || !shortcut || event.repeat) return false;
    if (
      Boolean(event.altKey) !== Boolean(shortcut.altKey) ||
      Boolean(event.ctrlKey) !== Boolean(shortcut.ctrlKey) ||
      Boolean(event.shiftKey) !== Boolean(shortcut.shiftKey) ||
      Boolean(event.metaKey) !== Boolean(shortcut.metaKey)
    ) {
      return false;
    }
    if (shortcut.code && event.code) {
      return event.code === shortcut.code;
    }
    if (shortcut.key && event.key) {
      return event.key.toLowerCase() === shortcut.key.toLowerCase();
    }
    return false;
  }

  function isEditableTarget(target) {
    if (!target || typeof target !== 'object') return false;
    const tag = (target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(target.isContentEditable);
  }

  function showToast(title, detailUrl, isError) {
    const existing = document.getElementById('eh-toolkit-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'eh-toolkit-toast';
    Object.assign(toast.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: '2147483647',
      maxWidth: '420px',
      padding: '12px 14px',
      borderRadius: '10px',
      background: isError ? 'rgba(69, 26, 3, 0.96)' : 'rgba(15, 23, 42, 0.95)',
      color: '#f8fafc',
      border: isError
        ? '1px solid rgba(245, 158, 11, 0.8)'
        : '1px solid rgba(59, 130, 246, 0.75)',
      boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      fontSize: '13px',
      lineHeight: '1.45',
      backdropFilter: 'blur(8px)'
    });

    const titleEl = document.createElement('div');
    titleEl.textContent = title;
    titleEl.style.fontWeight = '600';
    titleEl.style.marginBottom = detailUrl ? '4px' : '0';
    titleEl.style.color = isError ? '#fbbf24' : '#60a5fa';
    toast.appendChild(titleEl);

    if (detailUrl) {
      const urlEl = document.createElement('div');
      urlEl.textContent = detailUrl;
      Object.assign(urlEl.style, {
        wordBreak: 'break-all',
        fontSize: '12px',
        color: '#e2e8f0',
        background: 'rgba(255,255,255,0.08)',
        padding: '6px 8px',
        borderRadius: '6px'
      });
      toast.appendChild(urlEl);
    }

    const durationMs = isError
      ? Number(currentSettings.toastErrorDurationMs) || 7000
      : Number(currentSettings.toastDurationMs) || 3200;

    (document.body || document.documentElement).appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, durationMs);
  }

  async function writeClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      (document.body || document.documentElement).appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  async function resolveCandidateUrl(selectedText) {
    if (selectedText) {
      const selectedConverted = convertUrlForCopy(selectedText, currentSettings);
      if (selectedConverted) return selectedConverted;
    }
    const pageConverted = convertUrlForCopy(window.location.href, currentSettings);
    if (pageConverted) return pageConverted;

    if (navigator.clipboard && navigator.clipboard.readText) {
      try {
        const clipText = (await navigator.clipboard.readText()).trim();
        const clipConverted = convertUrlForCopy(clipText, currentSettings);
        if (clipConverted) return clipConverted;
      } catch {
        // Ignore clipboard read denials
      }
    }
    return null;
  }

  function sendBgMessage(payload) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve(null);
        return;
      }
      chrome.runtime.sendMessage(payload, (resp) => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(resp);
      });
    });
  }

  function isUnavailableEhGalleryPage(doc) {
    if (!doc || !doc.body) return false;
    if (doc.querySelector('#gdt, .gm, #i1')) return false;
    const noticeBox = doc.querySelector('.d');
    const text = noticeBox ? noticeBox.textContent || '' : doc.body.textContent || '';
    return (
      text.includes('This gallery has been removed or is unavailable') ||
      text.includes('This page is not available')
    );
  }

  function isSadPandaDocument(doc) {
    if (!doc) return false;
    const ct = String(doc.contentType || '').toLowerCase();
    if (ct.startsWith('image/')) return true;
    if (!doc.body) return false;
    if (doc.querySelector('.ido, .gm, .itg, #nb, #i1')) return false;
    const children = doc.body.children;
    if (
      children &&
      children.length === 1 &&
      children[0].tagName === 'IMG' &&
      !(doc.body.textContent || '').trim()
    ) {
      return true;
    }
    return false;
  }

  function buildInnerSiteTargetUrl(rawUrl, settings) {
    try {
      const u = new URL(rawUrl);
      const mirror = normalizeDomain(settings && settings.mirrorDomain);
      const targetHost =
        settings && settings.enableMirrorRedirect && mirror ? mirror : 'exhentai.org';
      u.protocol = 'https:';
      u.hostname = targetHost;
      u.port = '';
      return { url: u.toString(), targetHost };
    } catch {
      return null;
    }
  }

  async function handleUnavailableEhGallery() {
    const path = window.location.pathname || '';
    const isGalleryOrPage =
      /^\/g\/\d+\/[0-9a-f]{10}/i.test(path) || /^\/s\/[0-9a-f]{10}\/\d+-\d+/i.test(path);
    if (!isGalleryOrPage) return;
    if (!isUnavailableEhGalleryPage(document)) return;

    const target = buildInnerSiteTargetUrl(window.location.href, currentSettings);
    if (!target) return;

    const dedupKey = `eh_toolkit_unavail_jump_${path}`;
    let alreadyJumped = false;
    try {
      alreadyJumped = sessionStorage.getItem(dedupKey) === '1';
    } catch {
      alreadyJumped = false;
    }

    const noticeEl = document.querySelector('.d') || document.body;
    if (noticeEl && !document.getElementById('eh-toolkit-jump-ex-btn')) {
      const wrap = document.createElement('div');
      wrap.style.marginTop = '12px';
      const btn = document.createElement('button');
      btn.id = 'eh-toolkit-jump-ex-btn';
      btn.textContent = `在里站 (${target.targetHost}) 打开此画廊`;
      Object.assign(btn.style, {
        padding: '8px 14px',
        borderRadius: '7px',
        border: '1px solid #3b82f6',
        background: '#2563eb',
        color: '#ffffff',
        fontSize: '13px',
        fontWeight: '600',
        cursor: 'pointer'
      });
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = '正在同步里站 Cookie 并跳转...';
        await sendBgMessage({ type: 'EH_ENSURE_EX_COOKIES' });
        window.location.href = target.url;
      });
      wrap.appendChild(btn);
      noticeEl.appendChild(wrap);
    }

    if (currentSettings.autoRedirectUnavailableToEx && !alreadyJumped) {
      try {
        sessionStorage.setItem(dedupKey, '1');
      } catch {
        // Ignore storage errors
      }
      showToast(
        `该画廊在表站不可见，正在同步 Cookie 并跳转至 ${target.targetHost}...`,
        target.url,
        false
      );
      await sendBgMessage({ type: 'EH_ENSURE_EX_COOKIES' });
      window.location.replace(target.url);
    }
  }

  function renderSadPandaHelper() {
    if (document.getElementById('eh-sad-panda-helper')) return;

    const card = document.createElement('div');
    card.id = 'eh-sad-panda-helper';
    Object.assign(card.style, {
      position: 'fixed',
      top: '18px',
      right: '18px',
      zIndex: '2147483647',
      maxWidth: '380px',
      padding: '14px 16px',
      borderRadius: '12px',
      background: 'rgba(15, 23, 42, 0.96)',
      color: '#f8fafc',
      border: '1px solid rgba(245, 158, 11, 0.8)',
      boxShadow: '0 14px 32px rgba(0,0,0,0.55)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      fontSize: '13px',
      lineHeight: '1.5'
    });

    const title = document.createElement('div');
    title.textContent = '检测到 ExHentai Sad Panda（里站访问受限）';
    Object.assign(title.style, {
      fontWeight: '700',
      color: '#fbbf24',
      marginBottom: '6px',
      fontSize: '14px'
    });

    const desc = document.createElement('div');
    desc.textContent =
      '可能原因：尚未同步表站登录 Cookie，或当前代理节点需要配置有效的 igneous 通行证。';
    Object.assign(desc.style, {
      color: '#cbd5e1',
      fontSize: '12px',
      marginBottom: '10px'
    });

    const statusLine = document.createElement('div');
    Object.assign(statusLine.style, {
      color: '#93c5fd',
      fontSize: '12px',
      marginBottom: '8px',
      display: 'none'
    });

    const btnRow = document.createElement('div');
    Object.assign(btnRow.style, {
      display: 'flex',
      gap: '8px',
      flexWrap: 'wrap'
    });

    const syncBtn = document.createElement('button');
    syncBtn.textContent = '一键同步表站 Cookie 并刷新';
    Object.assign(syncBtn.style, {
      padding: '6px 11px',
      borderRadius: '7px',
      border: 'none',
      background: '#3b82f6',
      color: '#fff',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer'
    });
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = '正在同步...';
      const resp = await sendBgMessage({ type: 'EH_SYNC_COOKIES_FROM_EH' });
      const st = resp && resp.cookieStatus;
      statusLine.style.display = 'block';
      if (st && st.exReady) {
        statusLine.style.color = '#34d399';
        statusLine.textContent = '已写入 Cookie 并清理 Sad Panda 缓存，正在刷新页面...';
        setTimeout(() => window.location.reload(), 400);
      } else {
        syncBtn.disabled = false;
        syncBtn.textContent = '重试同步';
        statusLine.style.color = '#fca5a5';
        statusLine.textContent =
          '未在表站检测到登录状态，请先登录 e-hentai.org 或点击右侧按钮手动填写 Cookie（含 igneous）。';
      }
    });

    const cfgBtn = document.createElement('button');
    cfgBtn.textContent = '打开控制台配置 Cookie';
    Object.assign(cfgBtn.style, {
      padding: '6px 11px',
      borderRadius: '7px',
      border: '1px solid #475569',
      background: 'rgba(148, 163, 184, 0.16)',
      color: '#e2e8f0',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer'
    });
    cfgBtn.addEventListener('click', () => {
      sendBgMessage({ type: 'EH_OPEN_DASHBOARD', hash: 'cookies' });
    });

    btnRow.appendChild(syncBtn);
    btnRow.appendChild(cfgBtn);
    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(statusLine);
    card.appendChild(btnRow);
    (document.body || document.documentElement).appendChild(card);
  }

  const FAV_GALLERY_HREF_RE = /\/g\/(\d+)\/([0-9a-f]{10})(?:\/|$|\?|#)/i;
  const archiverUrlCache = new Map();
  let favTableObserver = null;
  let isMutatingFavTable = false;

  function isFavoritesPagePath(pathname) {
    if (!pathname || typeof pathname !== 'string') return false;
    const clean = pathname.split('?')[0].split('#')[0].toLowerCase().replace(/\/+$/, '');
    return clean === '/favorites.php';
  }

  function extractArchiverUrlFromGalleryHtml(html, baseOrigin) {
    if (!html || typeof html !== 'string') return null;
    const originFallback =
      baseOrigin ||
      (typeof window !== 'undefined' && window.location && window.location.origin) ||
      'https://exhentai.org';
    const re = /((?:https?:\/\/[^\s'"<>]+)?\/?archiver\.php\?[^\s'"<>)]+)/gi;
    const matches = html.matchAll(re);
    for (const m of matches) {
      const raw = String(m[1] || '').replace(/&amp;/gi, '&').trim();
      if (!raw) continue;
      try {
        const parsed = new URL(raw, originFallback);
        if (
          (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
          parsed.pathname.toLowerCase().endsWith('/archiver.php') &&
          parsed.searchParams.has('gid') &&
          parsed.searchParams.has('token')
        ) {
          return parsed.toString();
        }
      } catch {
        // Skip invalid URL match
      }
    }
    return null;
  }

  function ensureFavArchiverStyles() {
    if (document.getElementById('eh-fav-archiver-style')) return;
    const style = document.createElement('style');
    style.id = 'eh-fav-archiver-style';
    style.textContent = `
      th.eh-fav-archiver-col,
      td.eh-fav-archiver-cell {
        width: 56px;
        min-width: 52px;
        text-align: center !important;
        vertical-align: middle !important;
        white-space: nowrap !important;
        padding: 3px 6px !important;
      }
      button.eh-fav-archiver-btn {
        display: inline-block;
        padding: 2px 8px;
        font-size: 11px;
        line-height: 1.5;
        font-weight: 600;
        border-radius: 4px;
        border: 1px solid rgba(148, 163, 184, 0.55);
        background: rgba(59, 130, 246, 0.14);
        color: inherit;
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
      }
      button.eh-fav-archiver-btn:hover:not(:disabled) {
        background: rgba(59, 130, 246, 0.3);
        border-color: #3b82f6;
      }
      button.eh-fav-archiver-btn:disabled {
        opacity: 0.55;
        cursor: wait;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeFavCompactArchiverUI() {
    if (favTableObserver) {
      favTableObserver.disconnect();
      favTableObserver = null;
    }
    isMutatingFavTable = true;
    try {
      document.querySelectorAll('[data-eh-archiver-injected="1"]').forEach((node) => {
        node.remove();
      });
      const styleEl = document.getElementById('eh-fav-archiver-style');
      if (styleEl) styleEl.remove();
    } finally {
      isMutatingFavTable = false;
    }
  }

  async function launchArchiverForGallery(galleryUrl, btnEl) {
    if (!btnEl || btnEl.dataset.loading === '1') return;
    btnEl.dataset.loading = '1';
    btnEl.disabled = true;
    btnEl.textContent = '获取中...';

    try {
      let archiverUrl = archiverUrlCache.get(galleryUrl) || '';
      if (!archiverUrl) {
        const res = await fetch(galleryUrl, { credentials: 'include' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType.startsWith('image/')) {
          throw new Error('站点返回 Sad Panda，请先同步或配置里站 Cookie');
        }
        if (!contentType.includes('text/html')) {
          throw new Error('画廊页面返回异常内容');
        }
        const html = await res.text();
        if (
          html.includes('This page requires you to log on') ||
          html.includes('You must be logged in') ||
          html.includes('name="UserName"')
        ) {
          throw new Error('当前站点未登录或登录已失效');
        }
        if (
          html.includes('This gallery has been removed or is unavailable') ||
          html.includes('Gallery not found')
        ) {
          throw new Error('该画廊已被删除或当前域名不可访问');
        }
        archiverUrl = extractArchiverUrlFromGalleryHtml(html, window.location.origin);
        if (!archiverUrl) {
          throw new Error('未在画廊详情页找到 Archive Download 链接');
        }
        archiverUrlCache.set(galleryUrl, archiverUrl);
      }

      const resp = await sendBgMessage({
        type: 'EH_OPEN_ARCHIVER_WINDOW',
        url: archiverUrl
      });
      if (!resp || !resp.ok) {
        const win = window.open(
          archiverUrl,
          'eh_archiver',
          'scrollbars=yes,width=520,height=420'
        );
        if (!win) {
          throw new Error((resp && resp.error) || '弹窗被浏览器拦截，请允许弹窗或重试');
        }
      }
    } catch (err) {
      showToast(
        '启动 Archiver 下载失败',
        err && err.message ? `${err.message} (${galleryUrl})` : galleryUrl,
        true
      );
    } finally {
      btnEl.dataset.loading = '0';
      btnEl.disabled = false;
      btnEl.textContent = '下载';
    }
  }

  function injectFavCompactArchiverButtons(table) {
    if (!table) return;
    ensureFavArchiverStyles();
    isMutatingFavTable = true;
    try {
      const rows = Array.from(table.querySelectorAll('tr'));
      for (const tr of rows) {
        if (tr.querySelector('th')) {
          if (!tr.querySelector('th.eh-fav-archiver-col')) {
            const th = document.createElement('th');
            th.className = 'eh-fav-archiver-col';
            th.setAttribute('data-eh-archiver-injected', '1');
            th.textContent = 'Download';
            tr.appendChild(th);
          }
          continue;
        }

        if (tr.querySelector('td.eh-fav-archiver-cell')) continue;

        const links = Array.from(tr.querySelectorAll('a[href]'));
        let galleryUrl = '';
        for (const a of links) {
          const href = a.getAttribute('href') || '';
          const m = href.match(FAV_GALLERY_HREF_RE);
          if (m) {
            galleryUrl = `${window.location.origin}/g/${m[1]}/${m[2].toLowerCase()}/`;
            break;
          }
        }
        if (!galleryUrl) continue;

        const td = document.createElement('td');
        td.className = 'eh-fav-archiver-cell';
        td.setAttribute('data-eh-archiver-injected', '1');

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'eh-fav-archiver-btn';
        btn.textContent = '下载';
        btn.title = '启动 Archiver 打包下载 (等同画廊详情页 Archive Download)';
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          launchArchiverForGallery(galleryUrl, btn);
        });

        td.appendChild(btn);
        tr.appendChild(td);
      }
    } finally {
      isMutatingFavTable = false;
    }
  }

  function syncFavCompactArchiverUI() {
    if (
      currentSettings.enableFavCompactArchiver === false ||
      !classifyHost(window.location.hostname, currentSettings) ||
      !isFavoritesPagePath(window.location.pathname)
    ) {
      removeFavCompactArchiverUI();
      return;
    }

    const table = document.querySelector('table.itg.gltc');
    if (!table) {
      removeFavCompactArchiverUI();
      return;
    }

    injectFavCompactArchiverButtons(table);

    if (favTableObserver) {
      favTableObserver.disconnect();
    }
    favTableObserver = new MutationObserver(() => {
      if (isMutatingFavTable) return;
      if (currentSettings.enableFavCompactArchiver === false) return;
      const t = document.querySelector('table.itg.gltc');
      if (t) injectFavCompactArchiverButtons(t);
    });
    favTableObserver.observe(table, { childList: true, subtree: true });
  }

  const GALLERY_DETAIL_PATH_RE = /^\/g\/(\d+)\/([0-9a-f]{10})(?:\/|$)/i;

  function isGalleryDetailPagePath(pathname) {
    if (!pathname || typeof pathname !== 'string') return false;
    const clean = pathname.split('?')[0].split('#')[0];
    return GALLERY_DETAIL_PATH_RE.test(clean);
  }

  function extractGalleryTitlesFromDocument(doc) {
    if (!doc) return { mainTitle: '', japaneseTitle: '' };
    const gnEl =
      (doc.getElementById && doc.getElementById('gn')) ||
      (doc.querySelector && doc.querySelector('#gn'));
    const gjEl =
      (doc.getElementById && doc.getElementById('gj')) ||
      (doc.querySelector && doc.querySelector('#gj'));
    return {
      mainTitle: gnEl && gnEl.textContent ? gnEl.textContent.trim() : '',
      japaneseTitle: gjEl && gjEl.textContent ? gjEl.textContent.trim() : ''
    };
  }

  function resolveGalleryUrlForTitleCopy(rawUrl, settings) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    let u;
    try {
      u = new URL(rawUrl.trim());
    } catch {
      return '';
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const m = u.pathname.match(GALLERY_DETAIL_PATH_RE);
    const cleanUrl = m
      ? `${u.protocol}//${u.host}/g/${m[1]}/${m[2].toLowerCase()}/`
      : `${u.protocol}//${u.host}${u.pathname}`;

    if (!settings || settings.galleryTitleConvertUrl !== false) {
      const converted = convertUrlForCopy(cleanUrl, settings);
      if (converted && converted.convertedUrl) {
        return converted.convertedUrl;
      }
    }
    return cleanUrl;
  }

  function formatGalleryTitleCopyText({ mainTitle, japaneseTitle, url, kind, includeUrl }) {
    const gn = typeof mainTitle === 'string' ? mainTitle.trim() : '';
    const gj = typeof japaneseTitle === 'string' ? japaneseTitle.trim() : '';
    const lines = [];

    if (kind === 'main') {
      if (!gn) return '';
      lines.push(gn);
    } else if (kind === 'japanese') {
      if (!gj) return '';
      lines.push(gj);
    } else {
      if (gn && gj && gn !== gj) {
        lines.push(gn, gj);
      } else if (gn || gj) {
        lines.push(gn || gj);
      } else {
        return '';
      }
    }

    if (includeUrl && url && typeof url === 'string' && url.trim()) {
      lines.push(url.trim());
    }
    return lines.join('\n');
  }

  let galleryTitleDockCleanup = null;

  function resolveGalleryTitleMountPoint(doc) {
    if (!doc) return null;
    const gm = typeof doc.querySelector === 'function' ? doc.querySelector('div.gm') : null;
    if (gm) {
      return { container: gm, mode: 'gm' };
    }
    const gd2 = typeof doc.getElementById === 'function' ? doc.getElementById('gd2') : null;
    if (gd2) {
      return { container: gd2, mode: 'gd2' };
    }
    return null;
  }

  function computeGalleryTitleDockLayout({
    gmRect,
    viewportWidth,
    scrollX = 0,
    scrollY = 0,
    parentLeft = 0,
    parentTop = 0
  }) {
    if (!gmRect || typeof gmRect.right !== 'number' || typeof viewportWidth !== 'number') {
      return { layout: 'inline-below', width: null, left: null, top: null };
    }
    const rightSpace = viewportWidth - gmRect.right;
    if (rightSpace >= 178) {
      return {
        layout: 'dock-wide',
        width: 160,
        left: Math.round(gmRect.right + scrollX + 10 - parentLeft),
        top: Math.round(gmRect.top + scrollY - parentTop)
      };
    }
    if (rightSpace >= 108) {
      return {
        layout: 'dock-compact',
        width: 96,
        left: Math.round(gmRect.right + scrollX + 6 - parentLeft),
        top: Math.round(gmRect.top + scrollY - parentTop)
      };
    }
    return {
      layout: 'inline-below',
      width: typeof gmRect.width === 'number' && gmRect.width > 0 ? Math.round(gmRect.width) : null,
      left: null,
      top: null
    };
  }

  function applyGmThemeToTitleBar(bar, gmEl) {
    if (!bar || !gmEl || typeof window.getComputedStyle !== 'function') return;
    const cs = window.getComputedStyle(gmEl);
    if (!cs) return;
    const isTransparent = (val) =>
      !val || val === 'transparent' || val === 'rgba(0, 0, 0, 0)';
    if (!isTransparent(cs.backgroundColor)) {
      bar.style.setProperty('--eh-title-bg', cs.backgroundColor);
    } else {
      bar.style.removeProperty('--eh-title-bg');
    }
    if (!isTransparent(cs.borderTopColor)) {
      bar.style.setProperty('--eh-title-border', cs.borderTopColor);
    } else {
      bar.style.removeProperty('--eh-title-border');
    }
    if (cs.color && !isTransparent(cs.color)) {
      bar.style.setProperty('--eh-title-fg', cs.color);
    } else {
      bar.style.removeProperty('--eh-title-fg');
    }
  }

  function getOffsetParentOrigin(bar, scrollX, scrollY) {
    const offsetParent = bar && bar.offsetParent;
    if (
      !offsetParent ||
      offsetParent === document.documentElement ||
      typeof window.getComputedStyle !== 'function'
    ) {
      return { parentLeft: 0, parentTop: 0 };
    }
    const opStyle = window.getComputedStyle(offsetParent);
    if (!opStyle || opStyle.position === 'static') {
      return { parentLeft: 0, parentTop: 0 };
    }
    const opRect = offsetParent.getBoundingClientRect();
    return {
      parentLeft: opRect.left + scrollX + (parseFloat(opStyle.borderLeftWidth) || 0),
      parentTop: opRect.top + scrollY + (parseFloat(opStyle.borderTopWidth) || 0)
    };
  }

  function positionGalleryTitleBar(bar, gmEl) {
    if (!bar || !gmEl || typeof gmEl.getBoundingClientRect !== 'function') return;
    const gmRect = gmEl.getBoundingClientRect();
    const viewportWidth =
      (document.documentElement && document.documentElement.clientWidth) ||
      window.innerWidth ||
      0;
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;

    const prelim = computeGalleryTitleDockLayout({
      gmRect,
      viewportWidth,
      scrollX,
      scrollY
    });
    bar.className = `eh-title-bar-${prelim.layout}`;

    if (prelim.layout === 'inline-below') {
      bar.style.left = '';
      bar.style.top = '';
      bar.style.width = prelim.width ? `${prelim.width}px` : '';
      return;
    }

    const { parentLeft, parentTop } = getOffsetParentOrigin(bar, scrollX, scrollY);
    const finalLayout = computeGalleryTitleDockLayout({
      gmRect,
      viewportWidth,
      scrollX,
      scrollY,
      parentLeft,
      parentTop
    });
    bar.style.width = `${finalLayout.width}px`;
    bar.style.left = `${finalLayout.left}px`;
    bar.style.top = `${finalLayout.top}px`;
  }

  function clearGalleryTitleDockListeners() {
    if (typeof galleryTitleDockCleanup === 'function') {
      galleryTitleDockCleanup();
      galleryTitleDockCleanup = null;
    }
  }

  function bindGalleryTitleDockListeners(bar, gmEl) {
    clearGalleryTitleDockListeners();
    if (!bar || !gmEl) return;

    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) return;
      const requestFrame =
        typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame.bind(window)
          : (cb) => setTimeout(cb, 16);
      rafId = requestFrame(() => {
        rafId = 0;
        if (!document.contains(bar) || !document.contains(gmEl)) {
          clearGalleryTitleDockListeners();
          return;
        }
        applyGmThemeToTitleBar(bar, gmEl);
        positionGalleryTitleBar(bar, gmEl);
      });
    };

    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('load', scheduleUpdate, { passive: true });

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(gmEl);
    }

    galleryTitleDockCleanup = () => {
      if (rafId && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('load', scheduleUpdate);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }

  function ensureGalleryTitleStyles() {
    if (document.getElementById('eh-gallery-title-style')) return;
    const style = document.createElement('style');
    style.id = 'eh-gallery-title-style';
    style.textContent = `
      #eh-gallery-title-bar,
      #eh-gallery-title-bar * {
        box-sizing: border-box;
      }
      #eh-gallery-title-bar {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 11px;
        line-height: 1.35;
        text-align: left;
        color: var(--eh-title-fg, inherit);
        background: var(--eh-title-bg, rgba(128, 128, 128, 0.12));
        border: 1px solid var(--eh-title-border, rgba(128, 128, 128, 0.3));
        border-radius: 7px;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
      }
      #eh-gallery-title-bar.eh-title-bar-dock-wide {
        position: absolute;
        z-index: 10;
        padding: 8px 8px 9px;
      }
      #eh-gallery-title-bar.eh-title-bar-dock-compact {
        position: absolute;
        z-index: 10;
        padding: 6px;
      }
      #eh-gallery-title-bar.eh-title-bar-inline-below {
        position: static;
        margin: 8px auto;
        max-width: calc(100% - 12px);
        padding: 6px 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }
      #eh-gallery-title-bar.eh-title-bar-in-gd2 {
        position: static;
        margin-top: 8px;
        padding: 6px 8px;
        box-shadow: none;
        background: rgba(128, 128, 128, 0.06);
        background: color-mix(in srgb, currentColor 4%, transparent);
        border: 1px dashed rgba(128, 128, 128, 0.32);
      }
      #eh-gallery-title-bar .eh-title-bar-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding-bottom: 5px;
        margin-bottom: 6px;
        border-bottom: 1px solid rgba(128, 128, 128, 0.22);
        border-bottom-color: color-mix(in srgb, currentColor 14%, transparent);
      }
      #eh-gallery-title-bar.eh-title-bar-dock-compact .eh-title-bar-header {
        flex-direction: column;
        align-items: flex-start;
        gap: 3px;
        padding-bottom: 4px;
        margin-bottom: 5px;
      }
      #eh-gallery-title-bar.eh-title-bar-inline-below .eh-title-bar-header {
        padding-bottom: 0;
        margin-bottom: 0;
        border-bottom: none;
        gap: 10px;
      }
      #eh-gallery-title-bar .eh-title-bar-heading {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.2px;
        opacity: 0.85;
        white-space: nowrap;
      }
      #eh-gallery-title-bar label.eh-title-mode-toggle {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin: 0;
        padding: 0;
        font-size: 11px;
        font-weight: 500;
        opacity: 0.88;
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
      }
      #eh-gallery-title-bar label.eh-title-mode-toggle input[type="checkbox"] {
        margin: 0;
        padding: 0;
        width: 12px;
        height: 12px;
        accent-color: currentColor;
        cursor: pointer;
        appearance: auto;
      }
      #eh-gallery-title-bar .eh-title-btn-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 4px;
      }
      #eh-gallery-title-bar.eh-title-bar-dock-compact .eh-title-btn-grid {
        grid-template-columns: 1fr;
      }
      #eh-gallery-title-bar.eh-title-bar-inline-below .eh-title-btn-grid,
      #eh-gallery-title-bar.eh-title-bar-in-gd2 .eh-title-btn-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }
      #eh-gallery-title-bar button.eh-title-copy-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-width: 0;
        margin: 0;
        padding: 4px 6px;
        font-family: inherit;
        font-size: 11px;
        line-height: 1.35;
        font-weight: 600;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        border-radius: 4px;
        border: 1px solid rgba(128, 128, 128, 0.34);
        border-color: color-mix(in srgb, currentColor 22%, transparent);
        background: rgba(128, 128, 128, 0.12);
        background: color-mix(in srgb, currentColor 8%, transparent);
        color: inherit;
        cursor: pointer;
        appearance: none;
        transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
      }
      #eh-gallery-title-bar.eh-title-bar-inline-below button.eh-title-copy-btn,
      #eh-gallery-title-bar.eh-title-bar-in-gd2 button.eh-title-copy-btn {
        width: auto;
        padding: 3px 10px;
      }
      #eh-gallery-title-bar button.eh-title-copy-btn.eh-title-copy-btn-full {
        grid-column: 1 / -1;
        background: rgba(128, 128, 128, 0.18);
        background: color-mix(in srgb, currentColor 12%, transparent);
      }
      #eh-gallery-title-bar button.eh-title-copy-btn:hover:not(:disabled) {
        background: rgba(128, 128, 128, 0.24);
        background: color-mix(in srgb, currentColor 16%, transparent);
        border-color: rgba(128, 128, 128, 0.55);
        border-color: color-mix(in srgb, currentColor 42%, transparent);
      }
      #eh-gallery-title-bar button.eh-title-copy-btn.is-copied {
        border-color: #16a34a;
        background: rgba(22, 163, 74, 0.18);
      }
      #eh-gallery-title-bar button.eh-title-copy-btn:disabled {
        opacity: 0.42;
        cursor: not-allowed;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeGalleryTitleCopyUI() {
    clearGalleryTitleDockListeners();
    const bar = document.getElementById('eh-gallery-title-bar');
    if (bar) bar.remove();
    const styleEl = document.getElementById('eh-gallery-title-style');
    if (styleEl) styleEl.remove();
  }

  function placeGalleryTitleBar(bar, mount) {
    if (mount.mode === 'gm') {
      const parent = mount.container.parentNode;
      if (parent) {
        if (bar.parentNode !== parent || mount.container.nextSibling !== bar) {
          parent.insertBefore(bar, mount.container.nextSibling);
        }
      } else {
        mount.container.appendChild(bar);
      }
      applyGmThemeToTitleBar(bar, mount.container);
      positionGalleryTitleBar(bar, mount.container);
      bindGalleryTitleDockListeners(bar, mount.container);
      return;
    }

    clearGalleryTitleDockListeners();
    bar.className = 'eh-title-bar-in-gd2';
    bar.style.left = '';
    bar.style.top = '';
    bar.style.width = '';
    bar.style.removeProperty('--eh-title-bg');
    bar.style.removeProperty('--eh-title-border');
    bar.style.removeProperty('--eh-title-fg');
    if (bar.parentElement !== mount.container) {
      mount.container.appendChild(bar);
    }
  }

  function syncGalleryTitleCopyUI() {
    if (
      currentSettings.enableGalleryTitleCopy === false ||
      !classifyHost(window.location.hostname, currentSettings) ||
      !isGalleryDetailPagePath(window.location.pathname)
    ) {
      removeGalleryTitleCopyUI();
      return;
    }

    const mount = resolveGalleryTitleMountPoint(document);
    const titles = extractGalleryTitlesFromDocument(document);
    if (!mount || (!titles.mainTitle && !titles.japaneseTitle)) {
      removeGalleryTitleCopyUI();
      return;
    }

    ensureGalleryTitleStyles();

    const previewUrl = resolveGalleryUrlForTitleCopy(window.location.href, currentSettings);
    const modeTooltip =
      currentSettings.galleryTitleConvertUrl !== false
        ? `附带转换后链接: ${previewUrl}`
        : `附带当前页面链接: ${previewUrl}`;
    const jpDefaultLabel = titles.japaneseTitle ? '日文标题' : '无日文';

    const existingBar = document.getElementById('eh-gallery-title-bar');
    if (existingBar) {
      placeGalleryTitleBar(existingBar, mount);

      const checkEl = document.getElementById('eh-title-include-url-check');
      if (checkEl) {
        checkEl.checked = currentSettings.galleryTitleCopyMode === 'with_url';
        if (checkEl.parentElement) {
          checkEl.parentElement.title = modeTooltip;
        }
      }
      const mainBtn = existingBar.querySelector('[data-eh-title-kind="main"]');
      if (mainBtn) {
        mainBtn.disabled = !titles.mainTitle;
        mainBtn.dataset.ehDefaultLabel = '主标题';
      }
      const jpBtn = existingBar.querySelector('[data-eh-title-kind="japanese"]');
      if (jpBtn) {
        jpBtn.disabled = !titles.japaneseTitle;
        jpBtn.dataset.ehDefaultLabel = jpDefaultLabel;
        if (!jpBtn.classList.contains('is-copied')) {
          jpBtn.textContent = jpDefaultLabel;
        }
      }
      return;
    }

    const bar = document.createElement('div');
    bar.id = 'eh-gallery-title-bar';

    const header = document.createElement('div');
    header.className = 'eh-title-bar-header';

    const heading = document.createElement('span');
    heading.className = 'eh-title-bar-heading';
    heading.textContent = '标题复制';

    const includeLabel = document.createElement('label');
    includeLabel.className = 'eh-title-mode-toggle';
    includeLabel.title = modeTooltip;

    const includeCheck = document.createElement('input');
    includeCheck.type = 'checkbox';
    includeCheck.id = 'eh-title-include-url-check';
    includeCheck.checked = currentSettings.galleryTitleCopyMode === 'with_url';

    const includeText = document.createElement('span');
    includeText.textContent = '含链接';

    includeLabel.appendChild(includeCheck);
    includeLabel.appendChild(includeText);
    header.appendChild(heading);
    header.appendChild(includeLabel);

    const grid = document.createElement('div');
    grid.className = 'eh-title-btn-grid';

    const makeCopyButton = (kind, labelText, enabled, titleAttr, isFullWidth) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isFullWidth ? 'eh-title-copy-btn eh-title-copy-btn-full' : 'eh-title-copy-btn';
      btn.setAttribute('data-eh-title-kind', kind);
      btn.dataset.ehDefaultLabel = labelText;
      btn.textContent = labelText;
      btn.disabled = !enabled;
      if (titleAttr) btn.title = titleAttr;
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const latest = extractGalleryTitlesFromDocument(document);
        const includeUrl = Boolean(includeCheck.checked);
        const targetUrl = resolveGalleryUrlForTitleCopy(window.location.href, currentSettings);
        const text = formatGalleryTitleCopyText({
          mainTitle: latest.mainTitle,
          japaneseTitle: latest.japaneseTitle,
          url: targetUrl,
          kind,
          includeUrl
        });
        if (!text) {
          showToast('未获取到可复制的画廊标题', '', true);
          return;
        }
        const ok = await writeClipboard(text);
        if (ok) {
          if (btn.__ehCopiedTimer) {
            clearTimeout(btn.__ehCopiedTimer);
          }
          btn.classList.add('is-copied');
          btn.textContent = '已复制 ✓';
          btn.__ehCopiedTimer = setTimeout(() => {
            btn.classList.remove('is-copied');
            btn.textContent = btn.dataset.ehDefaultLabel || labelText;
            btn.__ehCopiedTimer = null;
          }, 1200);

          const kindNames = {
            main: '主标题',
            japanese: '日文标题',
            all: '全部标题'
          };
          showToast(
            `已复制画廊${kindNames[kind] || '标题'}${includeUrl ? '（含链接）' : ''}`,
            text,
            false
          );
          sendBgMessage({
            type: 'EH_NOTIFY_BADGE',
            text: 'OK',
            color: '#10b981'
          });
        } else {
          showToast('写入剪贴板失败，请手动复制', text, true);
        }
      });
      return btn;
    };

    grid.appendChild(
      makeCopyButton('main', '主标题', Boolean(titles.mainTitle), '复制 Main Gallery Title (#gn)', false)
    );
    grid.appendChild(
      makeCopyButton(
        'japanese',
        jpDefaultLabel,
        Boolean(titles.japaneseTitle),
        '复制 Japanese Script Title (#gj)',
        false
      )
    );
    grid.appendChild(
      makeCopyButton(
        'all',
        '全部标题',
        Boolean(titles.mainTitle || titles.japaneseTitle),
        '同时复制主标题与日文标题',
        true
      )
    );

    bar.appendChild(header);
    bar.appendChild(grid);

    placeGalleryTitleBar(bar, mount);
  }

  function maybeRunPageEnhancements() {
    if (pageCheckExecuted || !settingsLoaded) return;
    if (document.readyState === 'loading') return;
    pageCheckExecuted = true;

    const kind = classifyHost(window.location.hostname, currentSettings);
    if (kind === 'e-hentai') {
      handleUnavailableEhGallery();
    } else if (kind === 'exhentai' && isSadPandaDocument(document)) {
      renderSadPandaHelper();
    }
    syncFavCompactArchiverUI();
    syncGalleryTitleCopyUI();
  }

  function loadSettings() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({ type: 'EH_GET_SETTINGS' }, (resp) => {
        if (!chrome.runtime.lastError && resp && resp.ok && resp.settings) {
          currentSettings = { ...DEFAULT_CONTENT_SETTINGS, ...resp.settings };
          settingsLoaded = true;
          maybeRunPageEnhancements();
          return;
        }
        if (chrome.storage && chrome.storage.local) {
          chrome.storage.local.get(SETTINGS_KEY, (res) => {
            if (res && res[SETTINGS_KEY]) {
              currentSettings = { ...DEFAULT_CONTENT_SETTINGS, ...res[SETTINGS_KEY] };
            }
            settingsLoaded = true;
            maybeRunPageEnhancements();
          });
        } else {
          settingsLoaded = true;
          maybeRunPageEnhancements();
        }
      });
      return;
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(SETTINGS_KEY, (res) => {
        if (res && res[SETTINGS_KEY]) {
          currentSettings = { ...DEFAULT_CONTENT_SETTINGS, ...res[SETTINGS_KEY] };
        }
        settingsLoaded = true;
        maybeRunPageEnhancements();
      });
      return;
    }
    settingsLoaded = true;
    maybeRunPageEnhancements();
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    loadSettings();
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', maybeRunPageEnhancements, { once: true });
    } else {
      maybeRunPageEnhancements();
    }

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[SETTINGS_KEY]) {
          currentSettings = {
            ...DEFAULT_CONTENT_SETTINGS,
            ...(changes[SETTINGS_KEY].newValue || {})
          };
          if (document.readyState !== 'loading') {
            syncFavCompactArchiverUI();
            syncGalleryTitleCopyUI();
          }
        }
      });
    }

    window.addEventListener(
      'keydown',
      async (event) => {
        if (!currentSettings.enableShortcutCopy) return;
        if (!matchesShortcut(event, currentSettings.customShortcut)) return;
        const dedupMs = Number(currentSettings.copyDedupWindowMs) || 400;
        if (Date.now() - (window.__ehLastBgCopyAt || 0) < dedupMs) return;
        if (isEditableTarget(event.target)) return;

        const selection = window.getSelection
          ? String(window.getSelection()).trim()
          : '';

        if (isPlainCopyShortcut(currentSettings.customShortcut) && selection) {
          const selectedConverted = convertUrlForCopy(selection, currentSettings);
          if (!selectedConverted) {
            // Preserve normal Ctrl+C / Cmd+C when user selected regular text
            return;
          }
        }

        const result = await resolveCandidateUrl(selection);
        if (!result) return;

        event.preventDefault();
        event.stopPropagation();
        window.__ehLastContentCopyAt = Date.now();

        const ok = await writeClipboard(result.convertedUrl);
        if (ok) {
          showToast(
            result.unchanged ? '当前已是目标域名，已保持原链接并复制' : '已复制转换域名后的链接',
            result.convertedUrl,
            false
          );
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
            chrome.runtime.sendMessage({
              type: 'EH_NOTIFY_BADGE',
              text: 'OK',
              color: '#10b981'
            });
          }
        } else {
          showToast('写入剪贴板失败，请手动复制', result.convertedUrl, true);
        }
      },
      true
    );
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.__EH_CONTENT_EXPORTS__ = {
      normalizeDomain,
      classifyHost,
      convertUrlForCopy,
      isPlainCopyShortcut,
      matchesShortcut,
      isUnavailableEhGalleryPage,
      isSadPandaDocument,
      buildInnerSiteTargetUrl,
      isFavoritesPagePath,
      extractArchiverUrlFromGalleryHtml,
      isGalleryDetailPagePath,
      extractGalleryTitlesFromDocument,
      resolveGalleryUrlForTitleCopy,
      formatGalleryTitleCopyText,
      resolveGalleryTitleMountPoint,
      computeGalleryTitleDockLayout
    };
  }
})();
