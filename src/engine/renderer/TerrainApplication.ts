export interface TerrainViewport {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

export type TerrainApplicationEvent = 'resize' | 'pagehide' | 'pageshow';

export interface TerrainApplicationEventData {
  readonly persisted?: boolean;
}

export type TerrainApplicationEventListener = (event?: TerrainApplicationEventData) => void;

export interface TerrainApplicationHost {
  now(): number;
  requestAnimationFrame(callback: (now: number) => void): number;
  cancelAnimationFrame(handle: number): void;
  addEventListener(type: TerrainApplicationEvent, listener: TerrainApplicationEventListener): void;
  removeEventListener(type: TerrainApplicationEvent, listener: TerrainApplicationEventListener): void;
  getViewport(): TerrainViewport;
}

export interface TerrainApplicationCallbacks {
  update(now: number, deltaSeconds: number): void;
  resize(viewport: TerrainViewport): void;
  suspend?(): void;
  resume?(): void;
  dispose?(): void;
}

function createBrowserHost(): TerrainApplicationHost {
  return {
    now: () => performance.now(),
    requestAnimationFrame: callback => window.requestAnimationFrame(callback),
    cancelAnimationFrame: handle => window.cancelAnimationFrame(handle),
    addEventListener: (type, listener) => {
      window.addEventListener(type, listener as EventListener);
    },
    removeEventListener: (type, listener) => {
      window.removeEventListener(type, listener as EventListener);
    },
    getViewport: () => ({
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio || 1
    })
  };
}

/**
 * Управляет кадровым циклом, размером viewport и приостановкой страницы.
 * Создание сцены и конкретные операции renderer остаются во внедрённых callbacks.
 */
export class TerrainApplication {
  private initialized = false;
  private disposed = false;
  private suspended = true;
  private frameHandle: number | null = null;
  private previousTime: number | null = null;
  private readonly host: TerrainApplicationHost;

  constructor(
    private readonly callbacks: TerrainApplicationCallbacks,
    host?: TerrainApplicationHost
  ) {
    this.host = host ?? createBrowserHost();
  }

  init(): void {
    if (this.disposed) throw new Error('TerrainApplication уже освобождён');
    if (this.initialized) return;

    this.initialized = true;
    this.host.addEventListener('resize', this.handleResize);
    this.host.addEventListener('pagehide', this.handlePageHide);
    this.host.addEventListener('pageshow', this.handlePageShow);
    this.resume();
  }

  update(now: number, deltaSeconds: number): void {
    if (!this.initialized || this.suspended || this.disposed) return;
    const dt = Number.isFinite(deltaSeconds)
      ? Math.max(0, Math.min(deltaSeconds, 0.04))
      : 0;
    this.callbacks.update(now, dt);
  }

  resize(): void {
    if (!this.initialized || this.disposed) return;

    const viewport = this.host.getViewport();
    const width = Number.isFinite(viewport.width) ? Math.max(1, viewport.width) : 1;
    const height = Number.isFinite(viewport.height) ? Math.max(1, viewport.height) : 1;
    const pixelRatio = Number.isFinite(viewport.pixelRatio) && viewport.pixelRatio > 0
      ? viewport.pixelRatio
      : 1;

    this.callbacks.resize({ width, height, pixelRatio });
  }

  suspend(): void {
    if (!this.initialized || this.disposed || this.suspended) return;

    this.suspended = true;
    if (this.frameHandle !== null) {
      this.host.cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
    this.previousTime = null;
    this.callbacks.suspend?.();
  }

  resume(): void {
    if (!this.initialized || this.disposed || !this.suspended) return;

    this.suspended = false;
    this.resize();
    this.callbacks.resume?.();
    this.previousTime = this.host.now();
    this.scheduleFrame();
  }

  dispose(): void {
    if (this.disposed) return;

    const wasInitialized = this.initialized;
    const wasRunning = wasInitialized && !this.suspended;
    this.disposed = true;
    this.initialized = false;
    this.suspended = true;

    if (this.frameHandle !== null) {
      this.host.cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }

    if (wasInitialized) {
      this.host.removeEventListener('resize', this.handleResize);
      this.host.removeEventListener('pagehide', this.handlePageHide);
      this.host.removeEventListener('pageshow', this.handlePageShow);
    }

    this.previousTime = null;
    if (wasRunning) this.callbacks.suspend?.();
    this.callbacks.dispose?.();
  }

  private scheduleFrame(): void {
    if (!this.initialized || this.suspended || this.disposed || this.frameHandle !== null) return;
    this.frameHandle = this.host.requestAnimationFrame(this.handleFrame);
  }

  private readonly handleFrame = (now: number): void => {
    this.frameHandle = null;
    if (!this.initialized || this.suspended || this.disposed) return;

    const previous = this.previousTime;
    this.previousTime = now;
    const dt = previous === null ? 0 : (now - previous) / 1000;

    try {
      this.update(now, dt);
    } finally {
      this.scheduleFrame();
    }
  };

  private readonly handleResize = (): void => {
    this.resize();
  };

  private readonly handlePageHide: TerrainApplicationEventListener = event => {
    if (event?.persisted) this.suspend();
    else this.dispose();
  };

  private readonly handlePageShow: TerrainApplicationEventListener = event => {
    if (event?.persisted) this.resume();
  };
}
