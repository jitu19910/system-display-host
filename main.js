const {
  app,
  BrowserWindow,
  session,
  desktopCapturer,
  globalShortcut,
} = require("electron");
const {
  applyProtection,
  injectPiPFallback,
  injectMediaTracker,
  injectShortcutHint,
  clearIdleQuitTimer,
  showAllWindows,
  hideAllWindowsAndProtectCredits,
} = require("./windowHelpers");

app.setName("System Companion");

const CHROME_USER_AGENT =
  process.platform === "darwin"
    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemCompanion"
    : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemCompanion";

let mainWindow = null;
let isClickThrough = false;
let isQuitting = false;
const MOVE_STEP = 30;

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
  mainWindow.on("page-title-updated", (e) => e.preventDefault());
  injectPiPFallback(mainWindow);
  injectMediaTracker(mainWindow);
  injectShortcutHint(mainWindow);

  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideAllWindowsAndProtectCredits(() => {
        isQuitting = true;
      });
    }
  });

  if (process.platform === "darwin" && app.dock) {
    app.dock.hide();
  }

  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => {
    cb(perm === "media" || perm === "display-capture");
  });

  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    desktopCapturer
      .getSources({ types: ["screen"] })
      .then((sources) =>
        cb(sources.length ? { video: sources[0], audio: "loopback" } : {}),
      )
      .catch(() => cb({}));
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({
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
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    },
  }));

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
      (w) => !w.isDestroyed() && w.isVisible(),
    );
    if (anyVisible) {
      hideAllWindowsAndProtectCredits(() => {
        isQuitting = true;
      });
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
      mainWindow.setOpacity(
        Math.max(0.3, +(mainWindow.getOpacity() - 0.1).toFixed(1)),
      );
    }
  });

  globalShortcut.register("CommandOrControl+Up", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(
        Math.min(1.0, +(mainWindow.getOpacity() + 0.1).toFixed(1)),
      );
    }
  });

  globalShortcut.register("CommandOrControl+Shift+T", () => {
    isClickThrough = !isClickThrough;
    BrowserWindow.getAllWindows().forEach((w) => {
      if (!w.isDestroyed())
        w.setIgnoreMouseEvents(
          isClickThrough,
          isClickThrough ? { forward: true } : undefined,
        );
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
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showAllWindows();
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  clearIdleQuitTimer();
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
