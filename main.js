const {
  app,
  BrowserWindow,
  session,
  desktopCapturer,
  globalShortcut,
} = require("electron");

app.setName("System Display Host");

const CHROME_USER_AGENT =
  process.platform === "darwin"
    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemDisplayHost"
    : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Electron/SystemDisplayHost";

let mainWindow = null;

function applyProtection(win) {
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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 450,
    height: 650,
    title: "System Display Host",
    alwaysOnTop: true,
    frame: true,
    minimizable: false,
    autoHideMenuBar: true,
    skipTaskbar: true,
    opacity: 1.0,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  applyProtection(mainWindow);
  mainWindow.on('page-title-updated', function(e) { e.preventDefault(); });
  injectPiPFallback(mainWindow);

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
        title: "System Display Host",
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
    childWindow.webContents.setUserAgent(CHROME_USER_AGENT);
  });

  // Double-click karte hi turant dark loading screen dikhane ke liye
  mainWindow.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<html><body style="background:#0f172a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;"><h3>Starting...</h3></body></html>'
      )
  );

  // Turant baad aapki live website load karein
  setTimeout(() => {
    mainWindow.loadURL('https://app.orffosoft.com/app', {
      userAgent: CHROME_USER_AGENT,
    });
  }, 100);
}


function registerShortcuts() {
  globalShortcut.register("CommandOrControl+Shift+H", () => {
    BrowserWindow.getAllWindows().forEach((win) => {
      if (win.isVisible()) {
        win.hide();
      } else {
        win.show();
      }
    });
  });

  globalShortcut.register("CommandOrControl+Down", () => {
    if (mainWindow) {
      const currentOpacity = mainWindow.getOpacity();
      const newOpacity = Math.max(0.3, +(currentOpacity - 0.1).toFixed(1));
      mainWindow.setOpacity(newOpacity);
    }
  });

  globalShortcut.register("CommandOrControl+Up", () => {
    if (mainWindow) {
      const currentOpacity = mainWindow.getOpacity();
      const newOpacity = Math.min(1.0, +(currentOpacity + 0.1).toFixed(1));
      mainWindow.setOpacity(newOpacity);
    }
  });
}

app.whenReady().then(() => {
  createWindow();
  registerShortcuts();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
