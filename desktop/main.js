/** Shows the finished browser build in its own window. All game code lives in ../game. */
import { stat } from 'node:fs/promises';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, net, protocol, shell } from 'electron';

const GAME = app.isPackaged ? join(import.meta.dirname, 'game') : join(import.meta.dirname, '../game/dist');
// A real address instead of file://, so the game can load its files, save, and be recognised by the server.
const HOME = 'app://game';

// The page may only load its own files and talk to the dialogue server on this computer.
const POLICY = [
  "default-src 'self'",
  "connect-src 'self' blob: data: http://localhost:*",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
].join('; ');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

/** `--ai=mock` and `--seed=4` work like ?ai= and ?seed= in the browser. */
function startPage() {
  const query = new URLSearchParams({ ai: app.commandLine.getSwitchValue('ai') || 'live' });
  const seed = app.commandLine.getSwitchValue('seed');
  if (seed) query.set('seed', seed);
  return `${HOME}/index.html?${query}`;
}

async function serveGame(request) {
  const { host, pathname } = new URL(request.url);
  const file = normalize(join(GAME, decodeURIComponent(pathname)));
  const inside = host === 'game' && file.startsWith(GAME + sep);
  const found = inside && (await stat(file).then((info) => info.isFile(), () => false));
  if (!found) return new Response('Not found', { status: 404 });
  const response = await net.fetch(pathToFileURL(file).href);
  const headers = new Headers(response.headers);
  headers.set('content-security-policy', POLICY);
  return new Response(response.body, { status: response.status, headers });
}

function openWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    backgroundColor: '#1b2433',
    autoHideMenuBar: true,
    // The page gets no access to the computer. These are Electron's defaults, kept here on purpose.
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // The window only ever shows the game. Web links open in the normal browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(`${HOME}/`)) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'fullscreen'));
  void window.loadURL(startPage());
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  // Not awaited: Electron only gets ready once this file has finished running.
  void app.whenReady().then(() => {
    protocol.handle('app', serveGame);
    openWindow();
  });
} else {
  app.quit();
}
