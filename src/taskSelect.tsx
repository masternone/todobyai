import { createElement, type ComponentProps } from "react";
import { cx, fieldClass } from "./taskControls";

export function TaskSelect({
  label,
  displayValue,
  labelClassName,
  children,
  ...props
}: Omit<ComponentProps<"select">, "className"> & {
  label: string;
  displayValue: string;
  labelClassName?: string;
}) {
  return (
    <label className={cx("grid min-w-0 gap-1.5", labelClassName)}>
      <span className="text-xs font-bold text-ink-muted">{label}</span>
      <select
        {...props}
        className={cx(fieldClass, "task-select task-select--custom min-w-0 disabled:opacity-50")}
        suppressHydrationWarning
      >
        <button type="button">
          {createElement("selectedcontent", { hidden: true })}
          <span className="task-select__value">{displayValue}</span>
        </button>
        {children}
      </select>
    </label>
  );
}
