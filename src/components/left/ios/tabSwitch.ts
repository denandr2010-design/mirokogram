// A tap on the tab bar changes the screen at once, while swipes and the back button still slide it

const LIFETIME = 1000;

let notedAt: number | undefined;

export function noteTabSwitch() {
  notedAt = performance.now();
}

export function forgetTabSwitch() {
  notedAt = undefined;
}

export function getIsTabSwitch() {
  return notedAt !== undefined && performance.now() - notedAt < LIFETIME;
}
