import type { CameraController } from './CameraController.js';

export interface CameraInputCallbacks {
  isGraphOpen(): boolean;
  toggleGraph(): void;
  pickPin(): void;
  toggleFreeCamera(): void;
  toggleGrid(): void;
  toggleTriangles(): void;
  undo(): void;
  redo(): void;
  onPointerLockLost(): void;
}

export interface CameraInputTargets {
  readonly canvas: HTMLElement;
  readonly document: Document;
  readonly window: Window;
}

const MOVEMENT_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ControlLeft',
  'ControlRight'
]);

function isTextInput(target: EventTarget | null): boolean {
  const tagName = (target as HTMLElement | null)?.tagName;
  return typeof tagName === 'string' && /^(INPUT|SELECT|TEXTAREA)$/.test(tagName);
}

/**
 * Отвечает только за регистрацию DOM-ввода и передачу команд контроллеру камеры.
 * При detach обработчики удаляются, нажатые клавиши сбрасываются, а Pointer Lock
 * освобождается, если он принадлежит canvas редактора.
 */
export class CameraInputAdapter {
  private attached = false;

  constructor(
    private readonly targets: CameraInputTargets,
    private readonly controller: CameraController,
    private readonly callbacks: CameraInputCallbacks
  ) {}

  private readonly onCanvasClick = (): void => {
    const { canvas, document } = this.targets;
    if (!this.controller.pointerLocked && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  };

  private readonly onPointerLockChange = (): void => {
    const locked = this.targets.document.pointerLockElement === this.targets.canvas;
    const wasLocked = this.controller.pointerLocked;

    this.controller.setPointerLocked(locked);

    if (wasLocked && !locked) {
      this.callbacks.onPointerLockLost();
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    this.controller.handleMouseMove(event.movementX, event.movementY);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (isTextInput(event.target)) return;

    if (event.code === 'KeyN' && !event.repeat) {
      this.callbacks.toggleGraph();
      return;
    }

    if (this.callbacks.isGraphOpen()) return;

    if (event.code === 'KeyF' && !event.repeat && this.controller.pointerLocked) {
      this.callbacks.pickPin();
    }

    this.controller.setKey(event.code, true);

    if (event.code === 'KeyV' && !event.repeat) this.callbacks.toggleFreeCamera();
    if (event.code === 'KeyG' && !event.repeat) this.callbacks.toggleGrid();
    if (event.code === 'KeyT' && !event.repeat) this.callbacks.toggleTriangles();
    if (event.code === 'KeyZ' && !event.repeat) this.callbacks.undo();
    if (event.code === 'KeyY' && !event.repeat) this.callbacks.redo();

    if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.controller.setKey(event.code, false);
  };

  private readonly onWindowBlur = (): void => {
    this.controller.clearKeys();
  };

  attach(): void {
    if (this.attached) return;

    const { canvas, document, window } = this.targets;
    canvas.addEventListener('click', this.onCanvasClick);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    this.attached = true;

    const locked = document.pointerLockElement === canvas;
    if (locked !== this.controller.pointerLocked) {
      const wasLocked = this.controller.pointerLocked;
      this.controller.setPointerLocked(locked);
      if (wasLocked && !locked) this.callbacks.onPointerLockLost();
    }
  }

  detach(): void {
    if (!this.attached) return;

    const { canvas, document, window } = this.targets;
    canvas.removeEventListener('click', this.onCanvasClick);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.attached = false;

    const wasLocked = this.controller.pointerLocked || document.pointerLockElement === canvas;
    this.controller.clearKeys();
    this.controller.setPointerLocked(false);

    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (wasLocked) this.callbacks.onPointerLockLost();
  }

  dispose(): void {
    this.detach();
  }
}
