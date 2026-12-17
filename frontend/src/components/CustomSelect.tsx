import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface CustomSelectOption<T extends string = string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: CustomSelectOption<T>[];
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
  menuAlign?: "left" | "right";
  menuDirection?: "down" | "up";
  icon?: React.ReactNode;
}

export function CustomSelect<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  className = "",
  buttonClassName = "",
  menuAlign = "left",
  menuDirection = "down",
  icon,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] border border-[#DFEAE7] bg-[#F5F8F7] hover:bg-white hover:border-[#BFDCD5] text-xs font-semibold text-[#123047] transition-all duration-150 ${buttonClassName}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {icon}
          <span className="truncate">{selected?.label ?? value}</span>
          {selected?.sublabel && (
            <span className="text-[11px] font-normal text-[#526B79] truncate">
              {selected.sublabel}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#526B79] shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-[#087E78]" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute z-50 min-w-full w-60 max-h-64 overflow-y-auto bg-white border border-[#DFEAE7] rounded-xl shadow-xl p-1.5 space-y-0.5 ${
            menuAlign === "right" ? "right-0" : "left-0"
          } ${menuDirection === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                  isSelected
                    ? "bg-[#E7F4F1] text-[#087E78] font-semibold"
                    : "text-[#123047] hover:bg-[#F5F8F7]"
                }`}
              >
                <span className="min-w-0 truncate">
                  <span className="block truncate">{opt.label}</span>
                  {opt.sublabel && (
                    <span className="block text-[10px] font-normal text-[#526B79] truncate">
                      {opt.sublabel}
                    </span>
                  )}
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#087E78] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
