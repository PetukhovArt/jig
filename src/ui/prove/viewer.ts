export const STYLE = `
:root{color-scheme:light dark;--bg:#f4f6f9;--paper:#fff;--ink:#17243a;--sub:#506178;--line:#d5dde7;--link:#075bb9;--warn:#894400;--err:#ad2133}
@media(prefers-color-scheme:dark){:root{--bg:#10151e;--paper:#192231;--ink:#edf3ff;--sub:#b2bfd2;--line:#39485e;--link:#89beff;--warn:#ffc578;--err:#ff989f}}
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
figure{margin:6px 0 0;overflow:auto;max-height:76vh;background:var(--bg);border-radius:6px}
.canvas{position:relative;width:var(--zoom,100%)}
img{display:block;width:100%;background:white}
.overlay{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split,50%)) 0 0)}
.line{position:absolute;top:0;bottom:0;left:var(--split,50%);border-left:2px solid white;box-shadow:0 0 2px black}
table{width:100%;border-collapse:collapse;font-size:14px}
td,th{text-align:left;vertical-align:top;padding:6px;border-bottom:1px solid var(--line)}
.scroll{overflow:auto}
pre{white-space:pre-wrap;font:inherit}
`

export const SCRIPT = `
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
  const fromLink = () => show(frames.find(frame => '#' + frame.id === location.hash) ?? frames[0], false)
  fromLink()
  addEventListener('hashchange', fromLink)
  for (const filter of filters) filter.onchange = () => show(null,true)
  for (const link of document.querySelectorAll('[data-frame]')) {
    link.onclick = () => {
      const frame = frames[Number(link.dataset.frame)]
      show(frame,true)
      frame.focus()
    }
  }
  for (const input of document.querySelectorAll('input[type=range]')) {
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
