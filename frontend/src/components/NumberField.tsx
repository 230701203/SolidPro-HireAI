import { useEffect, useState } from "react";
import { Field, TextInput } from "@/components/ui";

/**
 * A number box you can actually clear and retype. The text lives in the box while you type; a value is passed on only
 * when it is a whole number inside [min, max], and a warning explains what is wrong otherwise. When you leave the box
 * an empty or out-of-range entry is put back to the nearest allowed number (so nothing invalid is ever submitted).
 */
export default function NumberField({ id, label, value, onChange, min, max, unit, required, hint }: {
  id: string; label: string; value: number; onChange: (n: number) => void; min: number; max: number;
  unit?: [string, string]; // [singular, plural], e.g. ["question", "questions"]
  required?: boolean; hint?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((t) => (t.trim() !== "" && Number(t) === value ? t : String(value))); }, [value]);
  const n = text.trim() === "" ? NaN : Number(text);
  const noun = (k: number) => (unit ? ` ${k === 1 ? unit[0] : unit[1]}` : "");
  let warning: string | undefined;
  if (text.trim() === "" || !Number.isInteger(n)) warning = `Enter a whole number. The minimum is ${min}${noun(min)}.`;
  else if (n < min) warning = `At least ${min}${noun(min)} ${min === 1 && unit ? "is" : "are"} required (minimum ${min}).`;
  else if (n > max) warning = `At most ${max}${noun(max)} allowed.`;
  return (
    <Field required={required} label={label} htmlFor={id} error={warning} hint={warning ? undefined : hint}>
      <TextInput
        id={id} type="number" inputMode="numeric" min={min} max={max} value={text} invalid={!!warning}
        onChange={(e) => {
          setText(e.target.value);
          const k = e.target.value.trim() === "" ? NaN : Number(e.target.value);
          if (Number.isInteger(k) && k >= min && k <= max) onChange(k);
        }}
        onBlur={() => {
          const k = Number.isInteger(n) ? Math.max(min, Math.min(max, n)) : min;
          setText(String(k));
          onChange(k);
        }}
      />
    </Field>
  );
}
