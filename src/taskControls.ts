export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

const buttonShape =
  "focus-ring inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition-colors duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-50";
const inactiveButton = "border-control-rule bg-surface text-ink hover:bg-app-canvas";
const activeButton = "border-accent bg-accent text-surface hover:bg-accent-hover";
export const iconButton = `${buttonShape} ${inactiveButton} h-11 min-h-11 w-11 p-0`;
export const fieldClass =
  "focus-ring min-h-11 w-full rounded-md border border-control-rule bg-surface px-3 text-ink disabled:cursor-not-allowed disabled:opacity-50";
export function buttonClass(active = false): string {
  return cx(buttonShape, active ? activeButton : inactiveButton);
}
