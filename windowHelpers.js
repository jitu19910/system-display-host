const { BrowserWindow, app } = require("electron");

let idleQuitTimer = null;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

function applyProtection(win) {
  if (!win || win.isDestroyed()) return;
  win.setContentProtection(true);
  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, "floating");
  }
}

function injectPiPFallback(win) {
  win.webContents.on("did-finish-load", () => {
    win.webContents
      .executeJavaScript(
        `if (window.documentPictureInPicture) { window.documentPictureInPicture.requestWindow = async () => window; }`,
      )
      .catch(() => {});
  });
}

function stopActiveMicAndSession(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents
    .executeJavaScript(
      `(function() {
        try {
          const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
          const stopBtn = buttons.find(b => {
            const txt = (b.innerText || b.getAttribute('aria-label') || '').toLowerCase();
            return txt.includes('stop') || txt.includes('pause') || txt.includes('end session') || txt.includes('mute');
          });
          if (stopBtn) stopBtn.click();
          if (window.__activeMediaStreams) {
            window.__activeMediaStreams.forEach(s => s.getTracks().forEach(t => t.stop()));
            window.__activeMediaStreams = [];
          }
        } catch (e) {}
      })();`,
    )
    .catch(() => {});
}

function injectMediaTracker(win) {
  win.webContents.on("did-finish-load", () => {
    win.webContents
      .executeJavaScript(
        `if (!window.__mediaTrackerInjected && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          window.__mediaTrackerInjected = true;
          window.__activeMediaStreams = [];
          const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async function(c) {
            const s = await orig(c);
            window.__activeMediaStreams.push(s);
            return s;
          };
        }`,
      )
      .catch(() => {});
  });
}

function injectShortcutHint(win) {
  win.webContents.on("did-finish-load", () => {
    const keyText =
      process.platform === "darwin" ? "Cmd + Shift + H" : "Ctrl + Shift + H";
    win.webContents
      .executeJavaScript(
        `if (!document.getElementById('sc-hint-bar')) {
          const bar = document.createElement('div');
          bar.id = 'sc-hint-bar';
          bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:24px;background:#0f172a;color:#cbd5e1;font-family:sans-serif;font-size:11px;display:flex;align-items:center;justify-content:center;gap:6px;z-index:999999;border-bottom:1px solid #1e293b;user-select:none;';
          bar.innerHTML = '<span>Press <strong style="color:#38bdf8">${keyText}</strong> to Hide / Show</span><span id="sc-hint-close" style="margin-left:8px;cursor:pointer;color:#64748b;font-weight:bold;">×</span>';
          document.body.style.paddingTop = '24px';
          document.body.appendChild(bar);
          document.getElementById('sc-hint-close').onclick = () => {
            bar.remove();
            document.body.style.paddingTop = '0px';
          };
        }`,
      )
      .catch(() => {});
  });
}

function clearIdleQuitTimer() {
  if (idleQuitTimer) {
    clearTimeout(idleQuitTimer);
    idleQuitTimer = null;
  }
}

function startIdleQuitTimer(onQuit) {
  clearIdleQuitTimer();
  idleQuitTimer = setTimeout(() => {
    if (onQuit) onQuit();
    app.quit();
  }, THIRTY_MINUTES_MS);
}

function showAllWindows() {
  clearIdleQuitTimer();
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      win.show();
      applyProtection(win);
    }
  });
}

function hideAllWindowsAndProtectCredits(onQuit) {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      stopActiveMicAndSession(win);
      win.hide();
    }
  });
  startIdleQuitTimer(onQuit);
}

module.exports = {
  applyProtection,
  injectPiPFallback,
  injectMediaTracker,
  injectShortcutHint,
  clearIdleQuitTimer,
  showAllWindows,
  hideAllWindowsAndProtectCredits,
};
