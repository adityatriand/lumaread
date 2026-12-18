import { LayoutGrid, List } from "lucide-react";

// List or grid for a page of cards (Library, Highlights & Notes, Bookmarks); desktop only, phones keep one column
export function ViewToggle({ grid, onChange }: { grid: boolean; onChange: (grid: boolean) => void }) {
  return (
    <div className="segmented desktop-only" role="radiogroup" aria-label="View">
      <button role="radio" aria-checked={!grid} aria-pressed={!grid} aria-label="List" title="List" onClick={() => onChange(false)}>
        <List size={16} aria-hidden="true" />
      </button>
      <button role="radio" aria-checked={grid} aria-pressed={grid} aria-label="Grid" title="Grid" onClick={() => onChange(true)}>
        <LayoutGrid size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
