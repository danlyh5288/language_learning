import type { ReactNode } from "react";

type FilterButtonProps = {
  active: boolean;
  icon: ReactNode;
  label: string;
  count: number;
  className?: string;
  onClick: () => void;
};

export function FilterButton({
  active,
  icon,
  label,
  count,
  className = "filter-button",
  onClick,
}: FilterButtonProps) {
  return (
    <button className={`${className} ${active ? "is-active" : ""}`} type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="tag-count">{count}</span>
    </button>
  );
}
