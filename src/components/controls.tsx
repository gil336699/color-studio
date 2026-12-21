// Small controls in the Liquid Glass style. Every control can carry a tooltip (data-tip) and its
// keyboard shortcut (data-key); the tooltip layer shows both.

import { useId, type ReactNode } from 'react'
import { arrowTo } from '../lib/keys'

export interface SegOption<T extends string | number> {
  value: T
  label: string
  tip?: string
  disabled?: boolean
}

export function Seg<T extends string | number>(props: {
  label: string
  value: T
  options: SegOption<T>[]
  onChange: (v: T) => void
  full?: boolean
}) {
  return (
    <div className={props.full ? 'seg full' : 'seg'} role="radiogroup" aria-label={props.label} onKeyDown={(e) => arrowTo(e, (i) => { const o = props.options[i]; if (o) props.onChange(o.value) })}>
      {props.options.map((o, i) => {
        const on = o.value === props.value || (i === 0 && !props.options.some((x) => x.value === props.value))
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={o.value === props.value}
            tabIndex={on ? 0 : -1}
            disabled={o.disabled}
            data-tip={o.tip}
            onClick={() => props.onChange(o.value)}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function Switch(props: { label: string; checked: boolean; onChange: (v: boolean) => void; tip?: string; shortcut?: string; disabled?: boolean; why?: string }) {
  const id = useId()
  return (
    <div className="row">
      <span id={id} data-tip={props.disabled && props.why ? props.why : props.tip} data-key={props.shortcut}>
        {props.label}
      </span>
      <button
        type="button"
        className="switch"
        role="switch"
        aria-checked={props.checked}
        aria-labelledby={id}
        disabled={props.disabled}
        data-tip={props.disabled && props.why ? props.why : props.tip}
        data-key={props.shortcut}
        onClick={() => props.onChange(!props.checked)}
      />
    </div>
  )
}

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  tip?: string
  disabled?: boolean
  why?: string
}) {
  const id = useId()
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100
  const tip = props.disabled && props.why ? props.why : props.tip
  return (
    <div>
      <div className="sec">
        <label htmlFor={id} data-tip={tip}>
          <span className={props.tip ? 'dotted' : undefined}>{props.label}</span>
        </label>
        <span className="val">{props.format ? props.format(props.value) : props.value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        data-tip={tip}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  )
}

export function Row(props: { label: ReactNode; value: ReactNode; tip?: string; sub?: ReactNode }) {
  return (
    <div className="row">
      <span data-tip={props.tip} className={props.tip ? 'dotted' : undefined}>
        {props.label}
      </span>
      <b>
        {props.value}
        {props.sub ? <span className="sub"> {props.sub}</span> : null}
      </b>
    </div>
  )
}

export function Section(props: { title: string; tip?: string; value?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <h2 className="sec">
        <span data-tip={props.tip} className={props.tip ? 'dotted' : undefined}>
          {props.title}
        </span>
        {props.value !== undefined ? <span className="val">{props.value}</span> : null}
      </h2>
      {props.children}
    </>
  )
}

export function Spark(props: { values: number[]; width: number; height: number; marks?: number[] }) {
  const v = props.values.filter((a) => Number.isFinite(a))
  if (v.length < 2) return <svg className="spark" width={props.width} height={props.height} aria-hidden="true" />
  // Skip the first few iterations, which dwarf the rest.
  const start = Math.min(3, v.length - 2)
  const tail = v.slice(start)
  const lo = Math.min(...tail)
  const hi = Math.max(...tail)
  const span = hi - lo || 1
  const n = v.length - 1
  const X = (i: number) => (i / n) * (props.width - 2) + 1
  const Y = (y: number) => props.height - 2 - ((Math.min(hi, Math.max(lo, y)) - lo) / span) * (props.height - 4)
  const d = v.map((y, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}`).join('')
  return (
    <svg className="spark" width={props.width} height={props.height} role="img" aria-label="Compliance by iteration">
      {(props.marks ?? []).map((m) => (
        <line key={m} x1={X(m)} x2={X(m)} y1={0} y2={props.height} stroke="var(--separator)" strokeWidth={1} />
      ))}
      <path d={d} fill="none" stroke="var(--tint)" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  )
}
