import { PerspectiveCamera } from 'three';
import { CameraController } from './CameraController.js';
import { CameraInputAdapter } from './CameraInputAdapter.js';

type FakeListener = (event: any) => void;

class FakeEventTarget {
  private readonly listeners = new Map<string, Map<EventListenerOrEventListenerObject, FakeListener>>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const handlers = this.listeners.get(type) ?? new Map<EventListenerOrEventListenerObject, FakeListener>();
    const callback: FakeListener = typeof listener === 'function'
      ? listener as FakeListener
      : event => listener.handleEvent(event as Event);
    handlers.set(listener, callback);
    this.listeners.set(type, handlers);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    const handlers = this.listeners.get(type);
    handlers?.delete(listener);
    if (handlers?.size === 0) this.listeners.delete(type);
  }

  dispatch(type: string, event: any = {}): void {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    for (const callback of [...handlers.values()]) callback(event);
  }

  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  countAll(): number {
    let count = 0;
    for (const handlers of this.listeners.values()) count += handlers.size;
    return count;
  }
}

class FakeDocument extends FakeEventTarget {
  pointerLockElement: Element | null = null;
  exitPointerLockCalls = 0;

  exitPointerLock(): void {
    this.exitPointerLockCalls++;
    this.pointerLockElement = null;
    this.dispatch('pointerlockchange');
  }
}

class FakeCanvas extends FakeEventTarget {
  requestPointerLockCalls = 0;

  constructor(private readonly ownerDocument: FakeDocument) {
    super();
  }

  requestPointerLock(): void {
    this.requestPointerLockCalls++;
    this.ownerDocument.pointerLockElement = this as unknown as Element;
    this.ownerDocument.dispatch('pointerlockchange');
  }
}

class FakeWindow extends FakeEventTarget {}

type TestKeyboardEvent = KeyboardEvent & { wasPrevented(): boolean };

function keyboardEvent(code: string, options: { repeat?: boolean; tagName?: string } = {}): TestKeyboardEvent {
  let prevented = false;
  const event = {
    code,
    repeat: options.repeat ?? false,
    target: options.tagName ? { tagName: options.tagName } : null,
    preventDefault: () => { prevented = true; },
    wasPrevented: () => prevented
  };
  return event as unknown as TestKeyboardEvent;
}

export function runCameraInputAdapterSelfTests(): { passed: string[] } {
  const passed: string[] = [];
  const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error('Camera input adapter self-test: ' + message);
    passed.push(message);
  };

  const document = new FakeDocument();
  const window = new FakeWindow();
  const canvas = new FakeCanvas(document);
  const camera = new PerspectiveCamera(70, 1, 0.1, 1000);
  const controller = new CameraController(camera);
  let graphOpen = false;
  const calls = {
    toggleGraph: 0,
    pickPin: 0,
    toggleFreeCamera: 0,
    toggleGrid: 0,
    toggleTriangles: 0,
    undo: 0,
    redo: 0,
    pointerLockLost: 0
  };

  const adapter = new CameraInputAdapter(
    {
      canvas: canvas as unknown as HTMLElement,
      document: document as unknown as Document,
      window: window as unknown as Window
    },
    controller,
    {
      isGraphOpen: () => graphOpen,
      toggleGraph: () => { calls.toggleGraph++; graphOpen = !graphOpen; },
      pickPin: () => { calls.pickPin++; },
      toggleFreeCamera: () => { calls.toggleFreeCamera++; },
      toggleGrid: () => { calls.toggleGrid++; },
      toggleTriangles: () => { calls.toggleTriangles++; },
      undo: () => { calls.undo++; },
      redo: () => { calls.redo++; },
      onPointerLockLost: () => { calls.pointerLockLost++; }
    }
  );

  adapter.attach();
  assert(canvas.count('click') === 1 && document.countAll() === 4 && window.count('blur') === 1,
    'attach регистрирует все обработчики ввода');
  adapter.attach();
  assert(canvas.countAll() + document.countAll() + window.countAll() === 6,
    'повторный attach не дублирует обработчики');

  canvas.dispatch('click');
  assert(canvas.requestPointerLockCalls === 1 && controller.pointerLocked,
    'щелчок по canvas запрашивает Pointer Lock');
  canvas.dispatch('click');
  assert(canvas.requestPointerLockCalls === 1,
    'повторный щелчок не запрашивает уже захваченный Pointer Lock');

  document.dispatch('mousemove', { movementX: 80, movementY: -40 });
  document.dispatch('mousemove', { movementX: 80, movementY: -40 });
  document.dispatch('mousemove', { movementX: 80, movementY: -40 });
  document.dispatch('mousemove', { movementX: 20, movementY: 10 });
  assert(Math.abs(controller.yaw + 0.044) < 1e-9,
    'движение мыши передаётся контроллеру после трёх защитных событий');

  const movementKey = keyboardEvent('KeyW');
  document.dispatch('keydown', movementKey);
  assert(controller.keys.KeyW === true && movementKey.wasPrevented(),
    'WASD устанавливает состояние клавиши и отменяет прокрутку страницы');
  document.dispatch('keyup', keyboardEvent('KeyW'));
  assert(controller.keys.KeyW === false, 'keyup сбрасывает состояние клавиши');

  document.dispatch('keydown', keyboardEvent('KeyV', { tagName: 'INPUT' }));
  assert(calls.toggleFreeCamera === 0, 'поля ввода не перехватывают горячие клавиши');
  document.dispatch('keydown', keyboardEvent('KeyN', { repeat: true }));
  assert(calls.toggleGraph === 0, 'повтор KeyN не переключает граф');
  document.dispatch('keydown', keyboardEvent('KeyN'));
  assert(calls.toggleGraph === 1 && graphOpen, 'KeyN открывает граф');
  document.dispatch('keydown', keyboardEvent('KeyW'));
  assert(controller.keys.KeyW !== true, 'при открытом графе камера не получает клавиши');
  document.dispatch('keydown', keyboardEvent('KeyN'));
  assert(calls.toggleGraph === 2 && !graphOpen, 'KeyN закрывает граф');

  document.dispatch('keydown', keyboardEvent('KeyF'));
  assert(calls.pickPin === 1, 'F вызывает выбор опорной точки при Pointer Lock');
  document.dispatch('keydown', keyboardEvent('KeyV'));
  document.dispatch('keydown', keyboardEvent('KeyG'));
  document.dispatch('keydown', keyboardEvent('KeyT'));
  document.dispatch('keydown', keyboardEvent('KeyZ'));
  document.dispatch('keydown', keyboardEvent('KeyY'));
  assert(calls.toggleFreeCamera === 1 && calls.toggleGrid === 1 && calls.toggleTriangles === 1,
    'V, G и T сохраняют команды режимов камеры и отображения');
  assert(calls.undo === 1 && calls.redo === 1, 'Z и Y сохраняют команды undo/redo');

  controller.setKey('KeyA', true);
  window.dispatch('blur');
  assert(controller.keys.KeyA === false, 'потеря фокуса окна сбрасывает нажатые клавиши');

  document.pointerLockElement = null;
  document.dispatch('pointerlockchange');
  assert(!controller.pointerLocked && calls.pointerLockLost === 1,
    'потеря Pointer Lock уведомляет runtime для завершения мазка');

  canvas.dispatch('click');
  assert(controller.pointerLocked, 'Pointer Lock можно повторно захватить после потери');

  controller.setKey('KeyD', true);
  adapter.detach();
  assert(!controller.keys.KeyD && !controller.pointerLocked,
    'detach сбрасывает клавиши и состояние Pointer Lock');
  assert(document.pointerLockElement === null && document.exitPointerLockCalls === 1,
    'detach освобождает Pointer Lock принадлежащий canvas');
  assert(calls.pointerLockLost === 2, 'detach завершает активный ввод один раз');
  assert(canvas.countAll() + document.countAll() + window.countAll() === 0,
    'detach удаляет все зарегистрированные обработчики');

  document.dispatch('keydown', keyboardEvent('KeyW'));
  assert(controller.keys.KeyW !== true, 'после detach события больше не доходят до контроллера');

  adapter.attach();
  document.dispatch('keydown', keyboardEvent('KeyW'));
  assert(controller.keys.KeyW === true, 'повторный attach восстанавливает обработку ввода');
  adapter.dispose();
  assert(canvas.countAll() + document.countAll() + window.countAll() === 0,
    'dispose удаляет обработчики повторно подключённого адаптера');
  adapter.dispose();
  assert(calls.pointerLockLost === 2, 'повторный dispose безопасен и не дублирует завершение мазка');

  return { passed };
}
