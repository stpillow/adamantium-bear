import { useId } from 'react'
import { Choice } from './FormParts.tsx'

/**
 * A yes/no question that starts unanswered: two choices side by side, neither taken until tapped.
 * Unanswered is said in words, so a blank question never reads as a "no".
 */
export function Answer({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: boolean | null
  options: readonly { value: boolean; label: string }[]
  onChange: (value: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className="text-body text-on-dark-dim">
        {label}
        {value === null ? <span className="text-on-dark">: not answered</span> : null}
      </p>
      <div role="radiogroup" aria-labelledby={id} className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <Choice key={option.label} compact label={option.label} selected={value === option.value} onSelect={() => onChange(option.value)} />
        ))}
      </div>
    </div>
  )
}
