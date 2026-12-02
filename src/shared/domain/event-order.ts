let last = 0;

export function nextEventOrder() {
  const now = Date.now();
  last = now > last ? now : last + 1;
  return last;
}
