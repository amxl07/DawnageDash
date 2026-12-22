import { forwardRef } from "react";

const look = "rounded-sm px-2 font-display text-[22px] font-medium leading-7";

/** The template's name, edited in place. An invisible copy of the text sizes the field, so a long name wraps instead of being cut. */
export const TemplateName = forwardRef<HTMLTextAreaElement, { value: string; onChange: (name: string) => void; placeholder: string }>(function TemplateName({ value, onChange, placeholder }, ref) {
  return (
    <div className="relative -mx-2 min-w-0 max-w-full">
      <span aria-hidden className={`invisible block min-w-[12ch] whitespace-pre-wrap break-words ${look}`}>{value || placeholder}</span>
      <textarea
        ref={ref}
        aria-label="Template name"
        rows={1}
        value={value}
        placeholder={placeholder}
        maxLength={100}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        className={`absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent text-foreground outline-none placeholder:text-muted-foreground hover:bg-secondary focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring ${look}`}
      />
    </div>
  );
});
