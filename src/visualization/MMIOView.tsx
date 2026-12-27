import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, History, X } from 'lucide-react'
import { clockEnabled, registers, type Board, type Register } from '../embedded/Hardware'
import { registerBanks } from '../embedded/BoardInspector'
import { lastWrite } from '../execution/VariableHistory'
import { ByteCell, type MemoryInspection } from './HexGrid'
import { byteHex } from './bitPattern'
import { hex } from './format'
import { Details } from './StorageInfo'
import './mmio.css'

interface Props extends MemoryInspection {
  board: Board
  bytes: boolean
}

const offsets = [0,1,2,3]

export function MMIOView(options: Props) {
  const {board, selection, inspect, close, bytes} = options
  const last = board.lastAccess
  const recent = registers.find(r => r.name === last?.name)
  const selected = registers.find(r => r.address === selection?.address)
  // Open the relevant peripheral on entry, then keep the layout still during
  // playback. A pointer jump can always reveal a register inside a closed bank.
  const [opened, setOpened] = useState(() => [(selected ?? recent)?.name.split('_')[0] ?? 'RCC'])
  const target = selected?.name.split('_')[0]
  useLayoutEffect(() => {
    if (target) setOpened(names => names.includes(target) ? names : [...names, target])
  }, [target])

  return <div className="mmio" role="group" aria-label="Memory-mapped I/O">
    <div className="mmio-title">
      <div className="hex-region">Memory-mapped I/O</div>
      {last && recent && <button onClick={() => inspect(recent.address)}>
        Last {last.kind} <code>{last.name}</code>
      </button>}
    </div>
    {registerBanks.map(({name, base, words}) => {
      const expanded = opened.includes(name) || name === target
      const gated = name.startsWith('GPIO') || name === 'TIM2'
      const enabled = clockEnabled(board, words[0].name)
      return <div className="mmio-bank" key={name} data-bank={name}>
        <button className="mmio-toggle" aria-expanded={expanded} onClick={() => {
          if (name === target) close()
          setOpened(expanded ? opened.filter(n => n !== name) : [...opened, name])
        }}>
          {expanded ? <ChevronDown/> : <ChevronRight/>}
          <strong>{name}</strong>
          <code>{hex(base)}</code>
          <small className="push" data-clock={gated ? enabled : undefined}>
            {gated ? 'Clock ' + (enabled ? 'on' : 'off') : words.length + ' registers'}
          </small>
        </button>
        {expanded && <>
          <div className="mmio-columns mmio-labels" aria-hidden="true">
            <span><span className="mmio-absolute">Address</span><span className="mmio-relative">Offset</span></span>
            <span>Register</span>
            {bytes ? offsets.map(i => <code key={i}>+{i}</code>) : <span className="mmio-word">Hex</span>}
            <span>Value</span>
          </div>
          {words.map(reg => <RegisterRow key={reg.name} reg={reg} base={base} options={options}/>)}
        </>}
      </div>
    })}
  </div>
}

function RegisterRow({options, reg, base}: {options: Props; reg: Register; base: number}) {
  const {bytes, board, view, selection, inspect, close, showHistory, history} = options
  const {name, address, access} = reg
  const block = view.allocations.get(address)!
  const selected = selection?.address === address
  const byte = selected && bytes ? selection.byte : undefined
  const value = board.regs[name]
  const writeOnly = access === 'WO'
  const command = writeOnly && selected ? lastWrite(view, block, 0)?.command : undefined
  const offset = '0x' + byteHex(address - base)
  const location = {
    address: address + (byte ?? 0), frame: 0, allocation: address, size: byte === undefined ? 4 : 1,
    name: byte === undefined ? name : name + ' byte +' + byte,
  }
  const showing = history?.address === location.address && history.size === location.size
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!selected || !row.current) return
    const focus = row.current.querySelector<HTMLButtonElement>('.hex-cell[aria-pressed=true], .mmio-name[aria-expanded=true]')
    focus?.focus({preventScroll:true})
    row.current.scrollIntoView({block:'nearest'})
  }, [selected, selection, bytes])
  const toggle = () => selected && byte === undefined ? close() : inspect(address)
  return <div className="mmio-row" ref={row} data-selected={selected} data-last={board.lastAccess?.name === name}>
    <div className="mmio-columns">
      <button className="mmio-name" data-allocation={address} onClick={toggle}
        aria-expanded={selected && byte === undefined}>
        <span className="mmio-sr">Inspect {name} at </span>
        <span className="mmio-absolute">{hex(address)}</span>
        <span className="mmio-relative">+{offset}</span>
        <strong>{name.split('_')[1]}</strong>
      </button>
      {writeOnly ? <button className="mmio-command" data-address={address} onClick={toggle}>
        <span className="mmio-sr">{name} · </span>Write only
      </button> : <>
        {bytes ? offsets.map(i => <ByteCell key={i} block={block} options={options} address={address+i} selected={i === byte}/>) :
          <button className="mmio-word" data-address={address} onClick={toggle}>{hex(value)}</button>}
        <button className="mmio-value" onClick={toggle} aria-label={name + ' value ' + value}>{value}</button>
      </>}
    </div>
    {selected && <div className="mmio-info">
      <div>
        <strong>{name}</strong>
        <code>{access}</code>
        <button className="push" aria-label={'History of ' + location.name} aria-pressed={showing}
          onClick={() => showHistory(showing ? undefined : location)}><History/></button>
        <button aria-label="Close register details" onClick={close}><X/></button>
      </div>
      <code>{hex(base)} + {offset} = {hex(address)}</code>
      {command !== undefined && <div>Last command <code>{hex(command)}</code></div>}
      <p>{reg.description}</p>
      <a href={'#about/registers/' + name}>Explore {name} fields</a>
      {!writeOnly && (byte !== undefined ? <Details block={block} index={0} byte={byte} view={view}/> :
        <details><summary>Bits and byte order</summary><Details block={block} index={0} view={view}/></details>)}
    </div>}
  </div>
}
