const {
  app,
  BrowserWindow,
  session,
  desktopCapturer,
  globalShortcut,
} = require("electron");

app.setName("System Companion");

const CHROME_USER_AGENT =
  process.platform === "darwin"
    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemCompanion"
    : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemCompanion";

let mainWindow = null;
let isClickThrough = false;
let idleQuitTimer = null;
let isQuitting = false;

const THIRTY_MINUTES_MS = 30 * 60 * 1000;
const MOVE_STEP = 30;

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
        `
        if (window.documentPictureInPicture) {
          window.documentPictureInPicture.requestWindow = async () => window;
        }
      `,
      )
      .catch(() => {});
  });
}

function stopActiveMicAndSession(win) {
  if (!win || win.isDestroyed()) return;
  win.webContents
    .executeJavaScript(
      `
      (function() {
        try {
          const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
          const stopBtn = buttons.find(b => {
            const txt = (b.innerText || b.getAttribute('aria-label') || '').toLowerCase();
            return txt.includes('stop') || txt.includes('pause') || txt.includes('end session') || txt.includes('mute');
          });
          if (stopBtn) stopBtn.click();

          if (window.__activeMediaStreams) {
            window.__activeMediaStreams.forEach(stream => {
              stream.getTracks().forEach(track => track.stop());
            });
            window.__activeMediaStreams = [];
          }
        } catch (e) {}
      })();
    `,
    )
    .catch(() => {});
}

function injectMediaTracker(win) {
  win.webContents.on("did-finish-load", () => {
    win.webContents
      .executeJavaScript(
        `
        if (!window.__mediaTrackerInjected && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          window.__mediaTrackerInjected = true;
          window.__activeMediaStreams = [];
          const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async function(constraints) {
            const stream = await origGetUserMedia(constraints);
            window.__activeMediaStreams.push(stream);
            return stream;
          };
        }
      `,
      )
      .catch(() => {});
  });
}

function startIdleQuitTimer() {
  clearIdleQuitTimer();
  idleQuitTimer = setTimeout(() => {
    isQuitting = true;
    app.quit();
  }, THIRTY_MINUTES_MS);
}

function clearIdleQuitTimer() {
  if (idleQuitTimer) {
    clearTimeout(idleQuitTimer);
    idleQuitTimer = null;
  }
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

function hideAllWindowsAndProtectCredits() {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      stopActiveMicAndSession(win);
      win.hide();
    }
  });
  startIdleQuitTimer();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 450,
    height: 650,
    title: "System Companion",
    alwaysOnTop: true,
    frame: true,
    minimizable: false,
    autoHideMenuBar: true,
    skipTaskbar: true,
    opacity: 1.0,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });

  applyProtection(mainWindow);
  mainWindow.on("page-title-updated", function (e) {
    e.preventDefault();
  });
  injectPiPFallback(mainWindow);
  injectMediaTracker(mainWindow);

  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideAllWindowsAndProtectCredits();
    }
  });

  if (process.platform === "darwin" && app.dock) {
    app.dock.hide();
  }

  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      if (permission === "media" || permission === "display-capture") {
        return callback(true);
      }
      callback(false);
    },
  );

  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer
      .getSources({ types: ["screen"] })
      .then((sources) => {
        if (sources && sources.length > 0) {
          callback({ video: sources[0], audio: "loopback" });
        } else {
          callback({});
        }
      })
      .catch(() => callback({}));
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 440,
        height: 640,
        title: "System Companion",
        alwaysOnTop: true,
        frame: true,
        minimizable: false,
        autoHideMenuBar: true,
        skipTaskbar: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
        },
      },
    };
  });

  mainWindow.webContents.on("did-create-window", (childWindow) => {
    applyProtection(childWindow);
    injectPiPFallback(childWindow);
    injectMediaTracker(childWindow);
    childWindow.webContents.setUserAgent(CHROME_USER_AGENT);
    childWindow.on("page-title-updated", (e) => e.preventDefault());
    childWindow.on("close", (e) => {
      if (!isQuitting) {
        e.preventDefault();
        childWindow.hide();
      }
    });
  });

  mainWindow.loadURL(
    "data:text/html;charset=utf-8," +
      encodeURIComponent(
        '<html><body style="background:#0f172a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><h3>Starting...</h3></body></html>',
      ),
  );

  setTimeout(() => {
    mainWindow.loadURL("https://app.orffosoft.com/app", {
      userAgent: CHROME_USER_AGENT,
    });
  }, 800);
}

function registerShortcuts() {
  globalShortcut.register("CommandOrControl+Shift+H", () => {
    const anyVisible = BrowserWindow.getAllWindows().some(
      (win) => !win.isDestroyed() && win.isVisible(),
    );
    if (anyVisible) {
      hideAllWindowsAndProtectCredits();
    } else {
      showAllWindows();
    }
  });

  const moveWindow = (dx, dy) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [x, y] = mainWindow.getPosition();
    mainWindow.setPosition(x + dx, y + dy);
  };

  globalShortcut.register("CommandOrControl+Shift+Up", () =>
    moveWindow(0, -MOVE_STEP),
  );
  globalShortcut.register("CommandOrControl+Shift+Down", () =>
    moveWindow(0, MOVE_STEP),
  );
  globalShortcut.register("CommandOrControl+Shift+Left", () =>
    moveWindow(-MOVE_STEP, 0),
  );
  globalShortcut.register("CommandOrControl+Shift+Right", () =>
    moveWindow(MOVE_STEP, 0),
  );

  globalShortcut.register("CommandOrControl+Down", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const currentOpacity = mainWindow.getOpacity();
      const newOpacity = Math.max(0.3, +(currentOpacity - 0.1).toFixed(1));
      mainWindow.setOpacity(newOpacity);
    }
  });

  globalShortcut.register("CommandOrControl+Up", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const currentOpacity = mainWindow.getOpacity();
      const newOpacity = Math.min(1.0, +(currentOpacity + 0.1).toFixed(1));
      mainWindow.setOpacity(newOpacity);
    }
  });

  globalShortcut.register("CommandOrControl+Shift+T", () => {
    isClickThrough = !isClickThrough;
    BrowserWindow.getAllWindows().forEach((win) => {
      if (!win.isDestroyed()) {
        if (isClickThrough) {
          win.setIgnoreMouseEvents(true, { forward: true });
        } else {
          win.setIgnoreMouseEvents(false);
        }
      }
    });
  });

  globalShortcut.register("CommandOrControl+Shift+Q", () => {
    isQuitting = true;
    clearIdleQuitTimer();
    app.quit();
  });
}

app.whenReady().then(() => {
  createWindow();
  registerShortcuts();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      showAllWindows();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  clearIdleQuitTimer();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
