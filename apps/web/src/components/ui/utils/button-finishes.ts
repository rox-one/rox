// Reuse shared elevation with Button edge colors on desktop and glass on touch.
// Pressed actions and open popup triggers flatten without moving the control.
// A list has many buttons, so Mercury keeps its blur for what floats.
export const raisedButtonStyles = [
  'not-touch:button-elevated touch:glass mercury:touch:[--glass-backdrop:none]',
  'not-touch:not-data-disabled:active:shadow-none not-touch:aria-pressed:shadow-none not-touch:popup-open:shadow-none',
].join(' ');
