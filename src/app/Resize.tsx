import { useRef } from 'react'

interface Props {
  label: string
  vertical?: boolean
  value: number
  min: number
  max: number
  reset: number
  change: (value: number) => void
}

export function Resize({label, vertical, value, min, max, reset, change}: Props) {
  const drag = useRef(0)
  function set(next: number) {
    change(Math.round(Math.min(max, Math.max(min, next))))
  }
  return <div role="separator" tabIndex={0} className="resize" title={label + ' · Double-click to reset'}
    aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={value + ' pixels'}
    onDoubleClick={() => change(reset)}
    onKeyDown={e => {
      const increment = vertical ? 'ArrowLeft' : 'ArrowDown'
      const decrement = vertical ? 'ArrowRight' : 'ArrowUp'
      if (e.key === increment) set(value + 20)
      else if (e.key === decrement) set(value - 20)
      else if (e.key === 'Home') set(min)
      else if (e.key === 'End') set(max)
      else return
      e.preventDefault()
    }}
    onPointerDown={e => {
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = value - (vertical ? -e.clientX : e.clientY)
    }}
    onPointerMove={e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) set(drag.current + (vertical ? -e.clientX : e.clientY))
    }}/>
}
