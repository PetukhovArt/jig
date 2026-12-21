export const STYLE = `
:root{color-scheme:light;--bg:#fff;--paper:#f7f8fa;--ink:#20232a;--sub:#485365;--line:#c8cfd8;--link:#123e82;--warn:#764100;--err:#a2162a}
:root[data-theme=dark]{color-scheme:dark;--bg:#1e1f22;--paper:#2b2d30;--ink:#f2f4f8;--sub:#c0c6d1;--line:#525863;--link:#c2dfff;--warn:#ffd08c;--err:#ffacb3}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif;max-width:1280px;margin:auto;padding:clamp(10px,2vw,28px);overflow-wrap:anywhere}
h1,h2,p{margin:0 0 .45rem}
h1{font-size:clamp(22px,3vw,32px);line-height:1.2}
h2{font-size:18px}
header,section,footer{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:clamp(12px,2vw,24px);margin-bottom:14px}
header{border-top:4px solid var(--link)}
header strong{font-size:17px}
.row{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap}
.stats{margin:12px 0;font-variant-numeric:tabular-nums}
small,label,th{font-size:13px;font-weight:550;color:var(--sub)}
a,summary{color:var(--link)}
summary{cursor:pointer;padding:7px 0;font-weight:600}
details{border-top:1px solid var(--line);margin-top:8px}
a{display:inline-block;padding-block:4px}
a:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--link);outline-offset:3px}
.warn,.sev-warn{color:var(--warn)}
.error,.sev-error{color:var(--err)}
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:12px}
select{min-height:40px;display:block;width:100%;padding:8px;border:1px solid var(--line);border-radius:6px;color:var(--ink);background:var(--bg);font:inherit;font-size:15px}
input{min-height:32px;accent-color:var(--link);max-width:100%;vertical-align:middle}
article{margin-top:12px}
article figure{margin:6px 0 0;overflow:auto;max-height:76vh;background:var(--bg);border-radius:6px}
.jig-diagram{margin:20px 0 32px}
.jig-diagram figcaption{font-size:17px;font-weight:650;margin-bottom:12px}
.jig-diagram iframe{display:block;width:100%;border:0;background:transparent}
.diagram-actions{display:flex;justify-content:flex-end;align-items:center;gap:12px;margin-top:8px;color:var(--sub)}
.code-tree{list-style:none;padding:clamp(10px,2vw,22px);margin:12px 0 0;background:var(--paper);border:1px solid var(--line);border-radius:12px;font-size:14px;line-height:1.75}
.code-file{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:8px 20px}
.code-path{display:flex;min-width:0;font-family:"JetBrains Mono",Consolas,ui-monospace,monospace}
.code-path code{font:inherit;min-width:0}
.code-branches{white-space:pre;color:var(--sub);flex-shrink:0}
.code-description{color:var(--sub)}
.code-path .file-added{color:#075c32;font-weight:650}
.code-path .file-modified,.code-path .file-renamed{color:var(--link);font-weight:650}
.code-path .file-deleted{color:var(--err);font-weight:650}
:root[data-theme=dark] .code-path .file-added{color:#85edaa}
@media(max-width:720px){.code-file{grid-template-columns:minmax(0,1fr);gap:0;margin-bottom:6px}.code-description{padding-inline-start:1rem}}
.canvas{position:relative;width:var(--zoom,100%)}
img{display:block;width:100%;background:white}
.overlay{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split,50%)) 0 0)}
.line{position:absolute;top:0;bottom:0;left:var(--split,50%);border-left:2px solid white;box-shadow:0 0 2px black}
table{width:100%;border-collapse:collapse;font-size:14px}
td,th{text-align:left;vertical-align:top;padding:6px;border-bottom:1px solid var(--line)}
.scroll{overflow:auto}
pre{white-space:pre-wrap;font:inherit}
.layout{display:grid;grid-template-columns:minmax(155px,205px) minmax(0,1fr);gap:clamp(16px,4vw,48px)}
nav{position:sticky;top:24px;align-self:start;display:grid;gap:4px}nav a{font-size:14px;text-decoration:none;padding:7px 10px;border-radius:6px}nav a:hover,nav a:focus-visible{background:var(--paper)}
header{background:var(--bg);border:0;border-bottom:1px solid var(--line);border-radius:0;padding:24px 0;margin-bottom:26px}
section,footer{background:var(--bg);border:0;padding:0 0 24px;margin:0 0 24px;border-bottom:1px solid var(--line);border-radius:0;scroll-margin:20px}
h1{font-size:clamp(28px,4vw,44px)}h2{font-size:clamp(20px,3vw,26px)}h3{margin:12px 0 8px}
.risk{padding:14px 18px;background:var(--paper);border-inline-start:4px solid var(--warn);margin:10px 0}
dl{margin:4px 0}dt{font-weight:bold}dd{margin:0 0 6px}
button,select{font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--sub);border-radius:6px;padding:7px 10px}button{cursor:pointer}button:focus-visible{outline:3px solid var(--link);outline-offset:3px}
#theme-switch{float:right;margin-left:12px}.word-table{table-layout:fixed}.word-table th:first-child{width:50%}.word-table th:last-child{width:clamp(76px,15%,125px)}
.image-link{background:none;color:var(--link);border:0;text-decoration:underline;text-align:start;padding:4px}
.example>.image-link{display:block}.pair{display:flex;gap:12px;align-items:flex-start}.pair>div{flex:1;min-width:0}.thumbnail{display:block;width:100%;border:0;padding:0;cursor:zoom-in}
.picture{display:block;position:relative}.mark{position:absolute;border:2px solid #ffcf38;box-shadow:0 0 0 1px #171717;pointer-events:none}.mark b{position:absolute;bottom:100%;left:0;background:#ffcf38;color:#141414;font:700 13px/1.3 system-ui;padding:1px 5px}
dialog{width:min(96vw,1500px);max-width:96vw;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px}dialog::backdrop{background:#121820da}dialog .row{justify-content:space-between;margin-bottom:8px}.detail-body{max-height:73vh;overflow:auto}
@media(max-width:720px){.layout{display:block}nav{position:static;display:flex;flex-wrap:wrap;gap:0;margin-bottom:16px}.pair{flex-direction:column}.pair>div{width:100%}}
`

export const SCRIPT = `
const themeButton=document.getElementById('theme-switch')
const root=document.documentElement
root.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'
themeButton.onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark'}
const dialog=document.getElementById('detail')
if(dialog){
  const body=dialog.querySelector('.detail-body'), zoom=document.getElementById('detail-zoom')
  let mark
  const center=()=>{if(mark){const a=body.getBoundingClientRect(),b=mark.getBoundingClientRect();body.scrollLeft+=b.left-a.left+(b.width-a.width)/2;body.scrollTop+=b.top-a.top+(b.height-a.height)/2}}
  zoom.oninput=()=>{body.firstElementChild.style.width=zoom.value+'%';center()}
  document.getElementById('close-detail').onclick=()=>dialog.close()
  for(const button of document.querySelectorAll('[data-image]')){
    const template=document.getElementById('image-'+button.dataset.image)
    if(button.hasAttribute('data-preview'))button.append(template.content.cloneNode(true))
    button.onclick=()=>{
      body.replaceChildren(template.content.cloneNode(true))
      document.getElementById('detail-title').textContent=button.getAttribute('aria-label')
      mark=button.dataset.point===undefined?null:body.querySelectorAll('.mark')[Number(button.dataset.point)]
      const img=body.querySelector('img');img.onload=center
      zoom.value=mark?Math.max(100,Math.min(450,8500/parseFloat(mark.style.width))):100
      dialog.showModal();zoom.oninput()
    }
  }
}
const frames = Array.from(document.querySelectorAll('article'))
const filters = Array.from(document.querySelectorAll('.filters select'))
function show(frame, changed) {
  let matches = frames
  for (const select of filters) {
    const key = select.name
    const options = new Map(matches.map(item => [item.dataset[key],item.dataset[key+'Label']]))
    const value = frame ? frame.dataset[key] : select.value
    select.replaceChildren(...Array.from(options, ([id,label]) => new Option(label,id)))
    if (options.has(value)) select.value = value
    matches = matches.filter(item => item.dataset[key] === select.value)
  }
  for (const item of frames) item.hidden = item !== (frame ?? matches[0])
  if (changed) document.getElementById('current').textContent = filters.map(s => s.selectedOptions[0].text).join(' · ')
}
if (frames.length) {
  const fromLink = () => {
    const frame = frames.find(item => '#' + item.id === location.hash)
    if(frame) frame.closest('.captures').open=true
    show(frame ?? frames[0], false)
  }
  fromLink()
  addEventListener('hashchange', fromLink)
  for (const filter of filters) filter.onchange = () => show(null,true)
  for (const link of document.querySelectorAll('[data-frame]')) {
    link.onclick = () => {
      const frame = frames[Number(link.dataset.frame)]
      frame.closest('.captures').open=true
      show(frame,true)
      frame.focus()
    }
  }
  for (const input of document.querySelectorAll('.captures input[type=range]')) {
    input.oninput = () => {
      input.closest('section').style.setProperty('--'+input.name, input.value+'%')
      for (const peer of document.getElementsByName(input.name)) {
        peer.value = input.value
        peer.nextElementSibling.textContent = input.value+'%'
      }
    }
  }
}
`
