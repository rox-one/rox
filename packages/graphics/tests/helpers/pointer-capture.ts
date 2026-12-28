// jsdom has no pointer capture. Each test dispatches where the pointer is held.
if (typeof HTMLElement !== 'undefined')
  HTMLElement.prototype.setPointerCapture ??= () => {};
