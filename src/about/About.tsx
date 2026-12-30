import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { builtins, builtinSignature } from '../runtime/Builtins'
import { registers } from '../embedded/Hardware'
import { hex } from '../visualization/format'
import { embeddedNames } from '../examples/embedded'
import { defaultLimits } from '../execution/Limits'
import { Guide } from './Guide'
import { RegisterGuide } from './RegisterGuide'
import gifenc from '../../node_modules/gifenc/LICENSE.md?raw'
import fflate from '../../node_modules/fflate/LICENSE?raw'
import mp4Muxer from '../../node_modules/mp4-muxer/LICENSE?raw'
import { filterEntries } from './reference'

const docs = 'https://github.com/streydog-agent/cimulator/blob/main/docs/'
const topics = [
  ['#about', 'Get started'], ['#about/language', 'C language'],
  ['#about/inspecting', 'Inspecting values'], ['#about/functions', 'Functions'], ['#about/errors', 'Errors'],
  ['#about/embedded', 'Embedded C'], ['#about/registers', 'Registers'], ['#about/studio', 'Animation Studio'],
]

function Intro() {
  return <>
    <h1>About Cimulator</h1>
    <p>Write a C program and watch expressions turn into values. The simulator runs in your browser. This short example uses its own session, so you can explore without changing your program.</p>
    <Guide/>
    <h2>In the editor</h2>
    <ol>
      <li>Pick an example or open <em>Editor tools</em> to start a blank program. Select <em>Simulate</em> to check and run the source.</li>
      <li>Step forward to see one change. Use Play for continuous playback. Step back or drag the timeline to revisit earlier states. Branch replaces the steps after your current position.</li>
      <li>Select a call frame to inspect its variables. Select a variable to see its bytes in Memory. Follow a pointer to find its target.</li>
      <li>Open Console to set input before starting or send a line when the program asks for it. Use EOF to end input.</li>
      <li>For macros and headers, choose Preprocess to follow each expansion. Expanded shows the resulting code. Unexpanded keeps the original spelling.</li>
    </ol>
    <p>To trace a write, decode a number or investigate a failing program, see <a href="#about/inspecting">Inspecting values</a>.</p>
    {location.protocol !== "file:" && <>
      <h2>Run offline</h2>
      <p>The ZIP contains the latest reviewed release. The live site may include newer examples and features. Extract the ZIP and open <code>Cimulator.html</code> in a modern browser. No installation or internet connection is required. External documentation links still need internet access.</p>
      <a href="https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip">Download offline version (ZIP)</a>
    </>}
    <h2>Keeping your work</h2>
    <p>Drafts and preferences stay in this browser when local storage is available. Use Download in the editor for each file you want to keep. Reloading clears execution history and undo. Returning from this page keeps your session.</p>
    <a href="https://github.com/streydog-agent/cimulator">Source code and contributor guide ↗</a>
  </>
}

function StudioGuide() {
  return <>
    <h1>Animation Studio</h1>
    <p>Turn a few steps into a demonstration for a slide. Cimulator draws each frame locally from recorded operations. It never needs screen recording permission or an upload. Review the preview for private code, input and output before sharing.</p>
    <h2>Show how multiplication groups before addition</h2>
    <ol>
      <li>Open <em>Arithmetic</em>, choose <em>Simulate</em> and step through the initialization of <code>result</code>. Choose <em>Export</em>. For a macro demonstration, open <em>Macros</em> and choose <em>Preprocess</em> instead.</li>
      <li>Choose <em>Step range</em>. Set <em>First</em> to the step that evaluates <code>10 * 2</code> and <em>Last</em> to the step that stores <code>25</code> in <code>result</code>. Both steps count. If an execution step is missing, close the dialog and run that far first.</li>
      <li>Choose <em>Code + variables</em> and play the preview. Watch the highlight pause before the expression changes. Scrubbing here leaves the simulator at its original step.</li>
      <li>Edit <em>Preview</em> to ask a question and <em>Result</em> to explain the answer. Choose <em>Use the same caption for both</em> to keep the preview text throughout the step. An edit applies only to that step, even inside a loop. <em>Clear</em> blanks both fields for this step. <em>Reset caption</em> restores the automatic text. Uncheck <em>Caption</em> to hide all captions.</li>
      <li>Choose a format and select <em>Download</em> before closing the dialog, which clears caption edits.</li>
    </ol>
    <h2>Combine several ranges</h2>
    <p>Choose <em>Multiple ranges</em> and enter steps in order, such as <code>1-3, 7, 10-12</code>. Skip the gaps or play them at 10× or 20× speed. Both options preserve the program state and original step numbers. PowerPoint and PNG sequences include only the selected steps.</p>
    <h2>Choose a format for PowerPoint</h2>
    <ul>
      <li><em>PNG</em> saves the frame you see. Use Insert → Pictures to add it to a slide. For a sequence, choose <em>ZIP</em> and extract the numbered images. Each shows one completed step.</li>
      <li><em>PowerPoint</em> creates a widescreen deck. Open the PPTX and advance one slide per step at your own pace. Each slide contains a picture of the completed step.</li>
      <li><em>GIF</em> is useful for a short loop. Insert it as a picture and start Slide Show to see it move.</li>
      <li><em>MP4</em> creates a silent H.264 video. Use Insert → Video and choose how to start it under Playback. Check the slideshow on the computer you plan to use.</li>
    </ul>
    <h2>If export stalls or a format is unavailable</h2>
    <p>MP4 depends on the browser and device having a working H.264 encoder at the selected resolution. Try 720p or choose GIF, PNG or a deck. If a job takes too long, cancel it and select fewer steps. Shorter timing and a lower frame rate also reduce GIF work.</p>
    <p>The standalone HTML includes the export tools. The latest offline release may be older than the live site. If Export is missing, check your version. The linked guide requires internet access.</p>
    <a href={docs + 'animation-studio.md'}>Export guide, limits and browser support ↗</a>
    <h2>Export library licenses</h2>
    <p>These notices are available offline.</p>
    <details><summary>gifenc · GIF encoding</summary><pre>{gifenc}</pre></details>
    <details><summary>fflate · ZIP and PowerPoint packaging</summary><pre>{fflate}</pre></details>
    <details><summary>mp4-muxer · MP4 packaging</summary><pre>{mp4Muxer}</pre></details>
  </>
}

function Inspecting() {
  return <>
    <h1>Inspecting values</h1>
    <p>Open <em>Browse</em>, choose the Inspecting values topic and select an example. Pause before main returns to inspect local variables. If the run has finished, step back once.</p>
    <h2>How do I read Memory?</h2>
    <p>Each row starts at the address on the left. Count across by one byte. Follow a label down to the first byte of its allocation. Heavy edges mark the ends, and dashed lines divide array elements. Select a label for the whole value or a byte for its address, bits and history. Select a pointer’s arrow to go to its target.</p>
    <p><code>00</code> is zero. <code>??</code> means there is no stored value to show. When you declare an uninitialized local variable, its bytes gain a label and colored boundaries. They stay <code>??</code> until you write a value. Unmarked bytes are unallocated. For example, two chars can sit side by side, followed by two padding bytes to align an int. A pointer one past a variable can have the same address as the next variable. It still belongs to the first variable and cannot access the second. Dots skip large gaps in the address range. Use the labeled expansion buttons to reveal hidden array rows. Strikethrough marks released storage. Choose <em>Show values</em> for the list of interpreted objects.</p>
    <h2>Which line changed this value?</h2>
    <p>In <em>Variable history</em>, the loop updates <code>total</code> through <code>*alias</code>. Open the history for total and find the write from 3 to 6. Jump there and check <code>i</code>. The previous write takes you to another visit to the same line.</p>
    <p>Rewinding preserves recorded steps. Branching or supplying different input replaces the later steps. Another variable with the same name in a different call has its own history.</p>
    <h2>What does a mask keep?</h2>
    <p>In <em>Bit masks</em>, pause at <code>flags &amp; mask</code>. A result bit is 1 only where both operands have a 1. The low byte changes as shown below.</p>
    <pre>{'  00101010   42\n& 00001111   15\n  ────────\n  00001010   10'}</pre>
    <p>In <em>Integer widths</em>, select <code>top</code> in Variables. Its highest bit is set. In Memory the byte <code>80</code> appears at offset +7 because the least significant byte comes first. Compare the signed and unsigned readings of those same bits.</p>
    <h2>Why does one tenth compare unequal?</h2>
    <p>In <em>Float precision</em>, inspect <code>small</code> and <code>precise</code>. Neither can store one tenth exactly. The float rounds it to 32 bits and the double rounds it to 64 bits. Converting the float to double preserves the earlier rounding.</p>
    <p>Inspect <code>sample</code> and select each IEEE 754 field to locate it in memory. For 5.75 the exponent is 129. Subtract the bias of 127 to get 2. The leading 1 and fraction give 1.4375, so the value is 1.4375 × 2². Try <em>Rounding and cancellation</em> to see an addition disappear.</p>
    <h2>Investigate a fault</h2>
    <p>Choose the <em>Undefined behavior lab</em> topic in Browse. Run the broken example and read the rule at the highlighted operation. For a runtime fault, step back to the last valid state. A compiler rejection happens before any execution history exists. The corrected program has its own draft.</p>
    <h2>Return to a step</h2>
    <p>Use <em>Bookmarks</em> beside the timeline to name a step and add a note. Choose a marker or list entry to return. Branching discards later bookmarks. Notes belong to this run and disappear when you reset or leave the simulation.</p>
    <div className="references">
      <a href={docs + 'variable-history.md'}>Variable history ↗</a>
      <a href={docs + 'bits.md'}>Integer bits ↗</a>
      <a href={docs + 'floats.md'}>Floating-point values ↗</a>
      <a href={docs + 'ub-lab.md'}>Undefined behavior lab ↗</a>
      <a href={docs + 'bookmarks.md'}>Bookmarks ↗</a>
    </div>
  </>
}

function Embedded() {
  return <>
    <h1>CIM-32 teaching board</h1>
    <p>CIM-32 is Cimulator’s teaching microcontroller, inspired by the STM32U5 family. It borrows peripheral names, register offsets and interrupt numbers from the <a href="https://github.com/STMicroelectronics/cmsis-device-u5/blob/main/Include/stm32u575xx.h">STM32U575 device header</a>. The labs use a simplified clock, pin wiring and interrupt model.</p>
    <p>Choose a lab below to open its editable program and hardware inspector. Use the lesson menu above the code to switch programs. For your own code, start a new CIM-32 program in Editor tools or include <code>&lt;cim32.h&gt;</code>.</p>
    <p>Look up <a href="#about/registers/GPIOA_MODER">GPIO pin modes</a>, <a href="#about/registers/TIM2_CR1">TIM2 controls</a> or <a href="#about/registers/EXTI_EXTICR4">interrupt routing</a> in the register guide. Older programs using <code>&lt;stm32u5xx.h&gt;</code> still select CIM-32.</p>
    <h2>From a press to a light</h2>
    <ol>
      <li>Open <a href="#embedded/First%20interrupt">First interrupt</a> and select <em>Run to button press</em>. The CPU sleeps at <code>__WFI()</code>. Step back to inspect how the program configured the board.</li>
      <li>Select <em>Press button</em>. PC13 rises and EXTI records the edge. Open the IRQ badge to inspect the masks and pending flag.</li>
      <li>Step forward. The handler appears on the call stack. Follow its write to RPR1 and watch PA5 light up. Select a transition under Trace to revisit its step.</li>
    </ol>
    <h2>Explore the labs</h2>
    <ol>{embeddedNames.map(name => <li key={name}><a href={'#embedded/' + encodeURIComponent(name)}>{name}</a></li>)}</ol>
    <h2>One second per blink</h2>
    <p>The timer runs at 1 MHz. With PSC = 999 and ARR = 499, an update takes 1,000 × 500 cycles or half a second. Two toggles complete a blink. PSC takes effect on update. Generating one through EGR loads the prescaler and sets UIF. Write zero to clear UIF before enabling the interrupt. Setting ARR to zero blocks counting.</p>
    <p>In <a href="#embedded/Timer%20blink">Timer blink</a>, select the amber time compression indicator during sleep. It shows how many hardware cycles the simulator grouped into one step and how playback speed affects the animation.</p>
    <h2>Register map</h2>
    <p>Open <em>Memory</em> and expand a peripheral under <em>Memory-mapped I/O</em>. Only mapped addresses appear. In Timer blink, look for PSC at TIM2 + <code>0x28</code>. Its four bytes <code>E7 03 00 00</code> represent 999, lowest byte first. Choose a register for its address and history or a byte for its bits. Write-only registers show commands in history.</p>
    <p>The board uses STM32U575 non-secure addresses. Enable the peripheral clock in RCC before reading or writing GPIO or TIM2. Each register occupies four bytes. WO means write-only, RO means read-only, RW permits both. W1C and W0C specify whether writing a one or zero clears a flag.</p>
    {registers.map(r => <details key={r.name}>
      <summary><code>{r.name}</code> · {hex(r.address)}</summary>
      <p>{r.description} {r.access} · Reset {hex(r.reset)} · Mask {hex(r.mask)}</p>
      <p><a href={'#about/registers/' + r.name}>Explore {r.name} fields and example code</a></p>
    </details>)}
    <h2>Where the model stops</h2>
    <p>PA5 drives an active-high LED and PC13 is an active-high button. Check your board schematic for its wiring. The lab models digital I/O and line 13 interrupts, with a fixed clock and simplified reset states. Cimulator keeps its usual eight-byte pointers. STM32U5 pointers are four bytes.</p>
    <p>One virtual cycle passes at each C statement boundary, loop test or update and block completion. Sleeping jumps to the next scheduled input or eligible timer update. Playback speed only changes the viewing pace. Simultaneous requests favor EXTI13 over TIM2. Interrupts cannot nest in these labs.</p>
    <p>Every written access runs, including volatile accesses. The simulator has no optimizing compiler. A single simulated <code>counter++</code> says nothing about atomicity on a physical board. Compare Lost update with Critical section to see a handler interrupt separate load and store statements.</p>
    <p>Inputs and transitions rewind with execution. Changing input in the past creates a new future. The schedule holds up to 128 edges and Trace shows the latest 128 transitions. Animation Studio includes the board with Variables.</p>
  </>
}

function Language() {
  return <>
    <h1>Supported C</h1>
    <p>Cimulator interprets a teaching subset of C. Start with <code>int main(void)</code>. You can use local and global variables, nested scopes, functions, recursion, arrays, pointers and casts.</p>
    <h2>How the machine works</h2>
    <p>Use if, switch, for, while and do–while to control execution. Each function call gets a stack frame. Static locals retain their values. File-level static names are private to a translation unit. Use extern to refer to a shared definition.</p>
    <p>Memory is little-endian. A char takes 1 byte, short takes 2, int and float take 4, and long, double and pointers take 8. Pointer arithmetic advances by the size of the pointed-to object.</p>
    <p>The simulator uses a deterministic evaluation order and stops for detected undefined behavior. Other C implementations can make different choices. Arbitrary system calls and file I/O are outside this subset.</p>
    <p>The <a href="#about/embedded">Embedded C labs</a> use volatile register access, GPIO, external interrupts and a timer.</p>
    <h2>Heap memory</h2>
    <p>Choose Malloc and free. Open Heap after allocation to inspect live storage, aliases and lost references. malloc leaves bytes uninitialized, calloc clears them and free ends the lifetime. A successful realloc starts a new lifetime even at the same address. Jump back to the last reachable step to investigate a leak.</p>
    <h2>Function pointers</h2>
    <p>In <code>int (*op)(int, int) = add</code>, the parentheses make op a pointer to a function. Without them, <code>int *op(int, int)</code> declares a function returning an integer pointer. Select the target to find its definition. Watch <code>op(2, 3)</code> resolve to <code>add(2, 3)</code> before entering add.</p>
    <p>Try Pass a callback and Dispatch table in Browse. The qsort and bsearch examples enter a comparator with two addresses. A negative result places the first element before the second. Zero means they compare equal.</p>
    <h2>Structs, unions and enums</h2>
    <p>Expand a struct to see its fields. Memory shows the gaps between them. Passing a struct copies its value, while a pointer lets the callee modify the original. Union members share bytes. The last written member is marked and other views depend on this simulator’s representation. Enum names appear beside their numbers.</p>
    <p>Use typedef for aliases, designated initializers for selected fields, sizeof for object size, _Alignof for alignment and offsetof from stddef.h for a field’s byte position.</p>
    <h2>Default limits</h2>
    <p>{defaultLimits.steps.toLocaleString('en-US')} operations, {defaultLimits.depth} nested calls, {defaultLimits.memoryKiB} KiB per memory region, {defaultLimits.consoleKiB} KiB per console stream and a {defaultLimits.historyMiB} MiB history budget. Change these under Execution limits. Applying changes restarts the run.</p>
    <div className="references">
      <a href={docs + 'heap.md'}>Heap lifetimes ↗</a>
      <a href={docs + 'callbacks.md'}>Function pointers ↗</a>
      <a href={docs + 'language.md'}>Language reference ↗</a>
      <a href={docs + 'preprocessor.md'}>Macros and files ↗</a>
      <a href={docs + 'performance.md'}>Limits and playback ↗</a>
      <a href={docs + 'architecture.md'}>Interpreter architecture ↗</a>
    </div>
  </>
}

function Functions() {
  return <>
    <h1>Built-in functions</h1>
    <p>Each signature starts with the return type. The dots in printf and scanf stand for additional arguments determined by the format string.</p>
    <a href={docs + 'library.md'}>Usage and simulator-specific behavior ↗</a>
    <h2>Bytes and strings</h2>
    <p>Try Moving bytes and Tokenize a buffer. In Memory → Hex, blue above a byte marks a read and orange below marks a write. Both edges appear on an overlapping move. Green marks the returned address or slice. A dotted underline marks the next strtok scan.</p>
    <p>snprintf reports the length it wanted to write, excluding the terminator. sscanf reports successful assignments. Neither uses the console. Select a byte to see its history.</p>
    <h2>The system clock</h2>
    <p>Try Elapsed time and Time-seeded dice. Expand System clock during execution. Simulated mode starts at 10 ms per VM operation. Frozen mode waits for manual advances. Real-time mode records new readings for later replay. A manual advance in the past starts a new branch.</p>
    <p>time returns Unix seconds. Each program operation costs one CPU tick, even in Frozen mode. There are 1,000 ticks per simulated CPU second. Playback speed has no effect. Local time uses a fixed offset from UTC.</p>
    <a href={docs + 'time.md'}>Clock settings, calendar formats and replay ↗</a>
    <h2>Library errors and limits</h2>
    <p>Include &lt;assert.h&gt; to check a condition once. A false assertion stops execution. Defining NDEBUG before including the header skips even side effects. With &lt;errno.h&gt;, clear errno before a conversion and save it immediately afterward. ERANGE signals a range error. perror writes to the shared console.</p>
    <p>Math results must be finite. Character classification uses ASCII. &lt;float.h&gt; and &lt;limits.h&gt; describe the simulator’s numeric limits. &lt;stdint.h&gt; supplies exact widths and &lt;inttypes.h&gt; adds matching printf and scanf macros.</p>
    {Array.from(new Set(builtins.map(b => b.header)), header =>
      <div key={header ?? 'extensions'}>
        <h2>{header ?? 'Teaching extensions'}</h2>
        {!header && <p>These helpers are specific to Cimulator and are outside standard C.</p>}
        {builtins.filter(b => b.header === header).map(fn => {
          return <code className="signature" key={fn.name}>{builtinSignature(fn)}</code>
        })}
      </div>)}
    <a href={docs + 'console.md'}>Console and formatting ↗</a>
  </>
}

function Errors() {
  const [query, search] = useState('')
  const [stage, select] = useState('')
  const [hint, filter] = useState('')
  const matches = filterEntries(query, stage, hint)
  return <>
    <h1>Error reference</h1>
    <p>Compiler checks happen before the first step. Runtime checks happen as the program runs. Select the location in a message to find the code. Open <em>What can I try?</em> for a hint when available.</p>
    <details>
      <summary>Three common fixes</summary>
      <ul>
        <li>Missing semicolon? Change <code>int n = 2</code> to <code>int n = 2;</code> before the next statement.</li>
        <li>Declared <code>score</code> but wrote <code>scroe</code>? Correct the spelling. A conditional hint requires one likely match.</li>
        <li>Declared <code>int a[3]</code>? The last element is <code>a[2]</code>. Reading <code>a[3]</code> goes one past the end.</li>
      </ul>
    </details>
    <div className="error-filters">
      <label><Search size={16}/>Find a problem<input type="search" placeholder="Try “overflow”" value={query} onChange={e => search(e.target.value)}/></label>
      <label>Stage<select value={stage} onChange={e => select(e.target.value)}>
        <option value="">All stages</option><option>Compiler</option><option>Runtime</option><option>Simulator</option>
      </select></label>
      <label>What can I try?<select value={hint} onChange={e => filter(e.target.value)}>
        <option value="">All</option><option>Yes</option><option>No</option><option>Conditional</option>
      </select></label>
    </div>
    <p role="status">{matches.length} {matches.length === 1 ? 'result' : 'results'}{!matches.length && ' · Try a shorter phrase or clear the filters.'}</p>
    {matches.map(item => <div className="error-entry" key={item.group + item.name}>
      <small>{item.stage} · {item.group}</small>
      <div>{item.name}</div>
      <span>Hint · {item.hint}</span>
    </div>)}
  </>
}

export default function About({ route }: {route: string}) {
  const page = useRef<HTMLElement>(null)
  const topic = route.startsWith('#about/registers/') ? '#about/registers' : route
  useEffect(() => {
    const heading = page.current?.querySelector('h1')
    if (heading) {
      document.title = heading.textContent + ' · Cimulator'
      // A selection updates the shareable address within the current guide.
      if (!page.current?.querySelector('.reg-select:focus-within')) {
        heading.tabIndex = -1
        heading.focus({preventScroll: true})
        if (page.current) page.current.scrollTop = 0
      }
    }
    return () => { document.title = 'Cimulator · C Editor' }
  }, [route])
  return <article ref={page} className="about" aria-label="About Cimulator">
    <div className="about-inner">
      <a className="back-link" href="#"><ArrowLeft size={18}/>Return to editor</a>
      <div role="navigation" aria-label="Documentation">
        {topics.map(([path,label]) => <a key={path} href={path} aria-current={topic === path ? 'page' : undefined}>{label}</a>)}
      </div>
      {topic === '#about/registers' ? <RegisterGuide route={route}/> :
        route === '#about/errors' ? <Errors/> : route === '#about/functions' ? <Functions/> :
        route === '#about/embedded' ? <Embedded/> : route === '#about/studio' ? <StudioGuide/> : route === '#about/language' ? <Language/> : route === '#about/inspecting' ? <Inspecting/> : <Intro/>}
    </div>
  </article>
}
