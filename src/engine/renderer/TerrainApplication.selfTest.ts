import {
  TerrainApplication,
  type TerrainApplicationEvent,
  type TerrainApplicationEventData,
  type TerrainApplicationEventListener,
  type TerrainApplicationHost,
  type TerrainViewport
} from './TerrainApplication.js';

class FakeTerrainApplicationHost implements TerrainApplicationHost {
  time = 100;
  viewport: TerrainViewport = { width: 800, height: 600, pixelRatio: 2 };
  private nextFrame = 1;
  readonly frames = new Map<number, (now: number) => void>();
  readonly listeners = new Map<TerrainApplicationEvent, Set<TerrainApplicationEventListener>>();

  now(): number {
    return this.time;
  }

  requestAnimationFrame(callback: (now: number) => void): number {
    const handle = this.nextFrame++;
    this.frames.set(handle, callback);
    return handle;
  }

  cancelAnimationFrame(handle: number): void {
    this.frames.delete(handle);
  }

  addEventListener(type: TerrainApplicationEvent, listener: TerrainApplicationEventListener): void {
    const listeners = this.listeners.get(type) ?? new Set<TerrainApplicationEventListener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: TerrainApplicationEvent, listener: TerrainApplicationEventListener): void {
    const listeners = this.listeners.get(type);
    listeners?.delete(listener);
    if (listeners?.size === 0) this.listeners.delete(type);
  }

  getViewport(): TerrainViewport {
    return { ...this.viewport };
  }

  fire(type: TerrainApplicationEvent, event: TerrainApplicationEventData = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }

  step(milliseconds: number): boolean {
    this.time += milliseconds;
    const next = this.frames.entries().next();
    if (next.done) return false;
    const [handle, callback] = next.value;
    this.frames.delete(handle);
    callback(this.time);
    return true;
  }

  get pendingFrames(): number {
    return this.frames.size;
  }

  get totalListeners(): number {
    let count = 0;
    for (const listeners of this.listeners.values()) count += listeners.size;
    return count;
  }
}

export function runTerrainApplicationSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error('TerrainApplication self-test: ' + message);
    passed.push(message);
  };

  const host = new FakeTerrainApplicationHost();
  const updates: Array<{ now: number; dt: number }> = [];
  const sizes: TerrainViewport[] = [];
  let suspendCount = 0;
  let resumeCount = 0;
  let disposeCount = 0;

  const app = new TerrainApplication({
    update: (now, dt) => updates.push({ now, dt }),
    resize: viewport => sizes.push(viewport),
    suspend: () => { suspendCount++; },
    resume: () => { resumeCount++; },
    dispose: () => { disposeCount++; }
  }, host);

  app.init();
  assert(sizes.length === 1 && sizes[0].width === 800 && sizes[0].height === 600
    && sizes[0].pixelRatio === 2, 'init передаёт исходный размер viewport и pixel ratio');
  assert(host.pendingFrames === 1, 'init запускает один кадровый callback');

  const listenersBeforeRepeat = host.totalListeners;
  app.init();
  assert(host.pendingFrames === 1 && host.totalListeners === listenersBeforeRepeat,
    'повторный init не создаёт второй цикл или обработчики');

  host.step(16);
  assert(updates.length === 1 && Math.abs(updates[0].dt - 0.016) < 1e-9,
    'update получает время кадра и фактический delta time');
  host.step(100);
  assert(Math.abs(updates[1].dt - 0.04) < 1e-9,
    'delta time ограничивается прежним максимумом 40 мс');

  host.viewport = { width: 1280, height: 720, pixelRatio: 1.5 };
  host.fire('resize');
  assert(sizes.length === 2 && sizes[1].width === 1280 && sizes[1].height === 720
    && sizes[1].pixelRatio === 1.5, 'resize передаёт renderer новые размеры viewport');

  host.fire('pagehide', { persisted: true });
  assert(host.pendingFrames === 0 && suspendCount === 1,
    'pagehide для BFCache останавливает цикл и приостанавливает ввод');
  const updatesBeforeSuspend = updates.length;
  assert(!host.step(16) && updates.length === updatesBeforeSuspend,
    'приостановленное приложение не выполняет update');

  host.viewport = { width: 1440, height: 900, pixelRatio: 2 };
  host.fire('pageshow', { persisted: true });
  assert(resumeCount === 2 && host.pendingFrames === 1 && sizes[2].width === 1440,
    'pageshow восстанавливает ввод, обновляет размер и запускает цикл заново');
  host.fire('pageshow', { persisted: true });
  assert(resumeCount === 2 && host.pendingFrames === 1,
    'повторный pageshow не дублирует кадровый цикл');

  host.fire('pagehide', { persisted: false });
  assert(disposeCount === 1 && host.pendingFrames === 0,
    'обычный pagehide завершает приложение и отменяет ожидающий кадр');
  assert(host.totalListeners === 0, 'dispose удаляет обработчики resize/pagehide/pageshow');
  assert(suspendCount === 2, 'завершение активного приложения сначала приостанавливает ввод');
  app.dispose();
  assert(disposeCount === 1, 'повторный dispose не вызывает очистку второй раз');

  const throwingHost = new FakeTerrainApplicationHost();
  const throwingApp = new TerrainApplication({
    update: () => { throw new Error('Проверочная ошибка кадра'); },
    resize: () => {}
  }, throwingHost);
  throwingApp.init();
  let updateFailed = false;
  try {
    throwingHost.step(16);
  } catch {
    updateFailed = true;
  }
  assert(updateFailed && throwingHost.pendingFrames === 1,
    'ошибка update не оставляет приложение без следующего кадра');
  throwingApp.dispose();

  const disposedHost = new FakeTerrainApplicationHost();
  let disposedBeforeInit = 0;
  const disposedApp = new TerrainApplication({
    update: () => {},
    resize: () => {},
    dispose: () => { disposedBeforeInit++; }
  }, disposedHost);
  disposedApp.dispose();
  assert(disposedBeforeInit === 1 && disposedHost.totalListeners === 0,
    'dispose до init освобождает внедрённые ресурсы без регистрации событий');
  let initRejected = false;
  try {
    disposedApp.init();
  } catch {
    initRejected = true;
  }
  assert(initRejected, 'init после dispose отклоняется');

  return { passed };
}
