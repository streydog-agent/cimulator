import { bases, registers } from '../embedded/Hardware'
import { hex } from '../visualization/format'
import { registerAccess, registerGuide } from './registerFields'
import './registerGuide.css'

const groups = ['GPIOA', 'GPIOC', 'TIM2', 'RCC', 'EXTI']
const permissions = {
  RW: 'Read and write', RO: 'Read only', WO: 'Write only',
  W0C: 'Readable · write 0 to clear', W1C: 'Readable · write 1 to clear',
}
const word = (n: number) => '0x' + n.toString(16).toUpperCase().padStart(8, '0')
const bits = Array.from({ length: 16 }, (_, i) => i)

export function RegisterGuide({ route }: {route: string}) {
  const [, , name, index] = route.split('/')
  const reg = registers.find(r => r.name === name) ?? registers.find(r => r.name === 'GPIOA_MODER')!
  const pin = index && bits.includes(Number(index)) ? Number(index) : reg.name.startsWith('GPIOC') ? 13 : 5
  const info = registerGuide(reg.name, pin)
  const { access, title, fields, device, gpio } = info
  const base = bases[device]
  function choose(next: string) {
    const samePort = gpio && next.startsWith(device + '_')
    location.hash = '#about/registers/' + next + (samePort ? '/' + pin : '')
  }
  return <>
    <h1>CIM-32 register guide</h1>
    <p>Explore the registers in <code>&lt;cim32.h&gt;</code>. Each occupies four bytes. The diagrams show field positions, independent of the running program.</p>
    <div className="reg-select">
      <label>Register
        <select value={reg.name} onChange={e => choose(e.target.value)}>
          {groups.map(group => <optgroup label={group} key={group}>
            {registers.filter(r => r.name.startsWith(group + '_')).map(r =>
              <option key={r.name} value={r.name}>{registerAccess(r.name)}</option>)}
          </optgroup>)}
        </select>
      </label>
      {gpio && <label>Pin
        <select value={pin} onChange={e => location.replace('#about/registers/' + reg.name + '/' + e.target.value)}>
          {bits.map(n => <option key={n} value={n}>P{device[4]}{n}</option>)}
        </select>
      </label>}
    </div>
    <div className="reg-card">
      <h2>{title} · <code>{access}</code></h2>
      <code>{hex(base)} + {hex(reg.address - base)} = {hex(reg.address)}</code>
      <dl className="reg-spec">
        <div><dt>Access · {reg.access}</dt><dd>{permissions[reg.access]}</dd></div>
        <div><dt>Reset</dt><dd><code>{word(reg.reset)}</code></dd></div>
        <div><dt>Implemented bits</dt><dd><code>{word(reg.mask)}</code></dd></div>
      </dl>
      <p>{reg.description}</p>
      <div className="reg-bits" aria-hidden="true">
        {[16, 0].map(start => <div key={start}>{bits.map(i => {
          const bit = start + 15 - i
          const field = fields.findIndex(f => bit >= f.low && bit <= f.high)
          return <span key={bit} data-field={field} data-used={!!(reg.mask & 2 ** bit)}>{bit}</span>
        })}</div>)}
      </div>
      <div className="reg-note">{gpio && 'Choose any pin from 0 to 15 to highlight its fields. '}Bit 0 is the least significant bit. {reg.mask !== 0xffffffff && 'Dimmed bits are unmodeled. Writes to them have no effect.'}</div>
      {fields.map(({name, low, high, mask, meaning}, i) => <div key={name} className="reg-field">
        <div><strong data-field={i}>{name}</strong>
          <span>{low === high ? 'Bit ' + low : 'Bits ' + high + '–' + low}</span>
          <code>Mask {word(mask)}</code>
        </div>
        <p>{meaning}</p>
      </div>)}
    </div>
    <h2>Try it in C</h2>
    <p>Include <code>&lt;cim32.h&gt;</code> and put these lines inside <code>main</code>. In the simulator, open Registers and select <code>{reg.name}</code>.</p>
    <pre className="reg-snippet">{info.example}</pre>
    <PeripheralNotes device={device} />
    <p><a href="#about/embedded">All CIM-32 labs and register addresses</a></p>
  </>
}

function PeripheralNotes({ device }: {device: keyof typeof bases}) {
  switch (device) {
    case 'GPIOA': case 'GPIOC': return <p>PA5 drives the active-high LED. PC13 reads the active-high button. Enable the port clock in <a href="#about/registers/RCC_AHB2ENR1">AHB2ENR1</a> before touching a port. Compare the output latch with the input sample in <a href="#embedded/LED%20output">LED output</a>.</p>
    case 'TIM2': return <>
      <h2>From ticks to interrupts</h2>
      <p>Enable the <a href="#about/registers/RCC_APB1ENR1">TIM2 clock</a>. Starting at zero with a nonzero ARR, one update takes <code>(PSC + 1) × (ARR + 1)</code> microseconds at 1 MHz. With PSC = 999 and ARR = 499, CNT visits 0 through 499 in 500 ms.</p>
      <p>An update sets UIF. If UIE, NVIC line 45 and global interrupts are enabled, the CPU can enter <code>TIM2_IRQHandler</code>. Clear UIF by writing zero. In <a href="#embedded/Timer%20blink">Timer blink</a>, two updates make a full blink.</p>
    </>
    case 'RCC': return <p>Enable each peripheral before accessing its registers. The enable bits start at zero. Try <a href="#embedded/Meet%20CIM-32">Meet CIM-32</a> with and without the clock write.</p>
    case 'EXTI': return <p>For the button, configure PC13 as an input and route line 13 to GPIOC. Select an edge, unmask line 13 and enable its NVIC interrupt. Try <a href="#embedded/First%20interrupt">First interrupt</a> and watch the pending flag change.</p>
  }
}
