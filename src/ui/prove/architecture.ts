import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import type { Language } from './report'

interface Diagram { title: string; source: string }
type FileKind = 'added' | 'modified' | 'deleted' | 'renamed'
interface ChangedFile { path: string; change: string; description: string; kind?: FileKind | undefined }

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const layers = ['app', 'pages', 'features', 'entities', 'shared', 'core']

interface Branch { children: Map<string, Branch>; file?: ChangedFile }

const kindOf = (file: ChangedFile): FileKind => {
  if (file.kind) return file.kind
  const change = file.change.trim().toLowerCase()
  if (/^(a|add(?:ed)?|new|новый|новая|добавлен[ао]?)$/.test(change)) return 'added'
  if (/^(d|deleted|removed|удал[её]н[ао]?)$/.test(change)) return 'deleted'
  if (/^(r|renamed|переименован[ао]?)$/.test(change)) return 'renamed'
  return 'modified'
}

function codeTree(files: readonly ChangedFile[]) {
  const root: Branch = { children: new Map() }
  for (const file of files) {
    let node = root
    for (const part of file.path.split('/').filter(Boolean)) {
      if (!node.children.has(part)) node.children.set(part, { children: new Map() })
      node = node.children.get(part)!
    }
    node.file = file
  }
  const rank = (name: string) => layers.includes(name) ? layers.indexOf(name) : layers.length
  const lines: string[] = []
  function walk(node: Branch, prefix: string) {
    const children = [...node.children].sort(([a],[b]) => rank(a) - rank(b) || a.localeCompare(b))
    children.forEach(([name, child], index) => {
      const last = index === children.length - 1
      const branch = '<span class="code-branches" aria-hidden="true">' + prefix + (last ? '└─ ' : '├─ ') + '</span>'
      if (child.file) {
        const { change, description } = child.file
        lines.push('<li class="code-file"><span class="code-path">' + branch +
          '<code class="file-' + kindOf(child.file) + '">' + escape(name) + '</code></span>' +
          '<span class="code-description"><strong>' + escape(change) + '</strong> · ' + escape(description) + '</span></li>')
      } else {
        lines.push('<li><span class="code-path">' + branch + '<code>' + escape(name) + '/</code></span></li>')
      }
      walk(child, prefix + (last ? '   ' : '│  '))
    })
  }
  walk(root, '')
  return '<ul class="code-tree">' + lines.join('\n') + '</ul>'
}

const frameScript = `
addEventListener('message', async event => {
  if(event.source !== parent || !event.data?.diagram) return;
  const {diagram, dark, failure} = event.data;
  const host = document.getElementById('diagram');
  document.documentElement.style.backgroundColor = dark ? '#1e1f22' : '#fff';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  try {
    if(!/^\\s*(?:flowchart|graph)\\s+(?:LR|RL|TB|BT|TD)\\b/.test(diagram) || /%%\\{|^\\s*click\\s/im.test(diagram)) throw Error();
    mermaid.initialize({startOnLoad:false, securityLevel:'strict', htmlLabels:false,
      theme:'base', themeVariables:{fontFamily:'system-ui', primaryTextColor:dark?'#f2f4f8':'#20232a',
      primaryColor:dark?'#303339':'#ffffff', primaryBorderColor:dark?'#b4bec7':'#54616d',
      textColor:dark?'#f2f4f8':'#20232a', lineColor:dark?'#b4bec7':'#54616d',
      clusterBkg:dark?'#24262b':'#f3f6fb', clusterBorder:dark?'#697585':'#a0afc2',
      edgeLabelBackground:dark?'#303339':'#fff'}, flowchart:{htmlLabels:false}});
    const {svg} = await mermaid.render('flow', diagram);
    host.innerHTML = svg;
  } catch {host.textContent = failure;}
  const resize = () => parent.postMessage({architectureHeight:Math.ceil(host.getBoundingClientRect().height + 4)}, '*');
  new ResizeObserver(resize).observe(host);
  resize();
}, {once:true});
`

function diagramsView(diagrams: readonly Diagram[], lang: Language) {
  const asset = 'mermaid-11.12.3.js.gz'
  const location = new URL(import.meta.url.endsWith('.ts') ? '../../../bin/' + asset : './' + asset, import.meta.url)
  const license = readFileSync(new URL('mermaid-LICENSE', location), 'utf8')
  const library = Buffer.concat([Buffer.from('/* Mermaid 11.12.3\n' + license + '\n*/\n'), gunzipSync(readFileSync(location))]).toString('base64')
  const frame = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'nonce-jig\';style-src \'unsafe-inline\';form-action \'none\';base-uri \'none\'">' +
    '<style>html,body{background:transparent;overflow:hidden}body{margin:0;font:15px system-ui;color:#757575}#diagram{text-align:center}svg{display:block;margin:auto;max-width:100%;height:auto}</style><div id="diagram"></div>' +
    '<script nonce="jig" src="data:text/javascript;base64,' + library + '"></script><script nonce="jig">' + frameScript + '</script>'
  const copy = lang === 'ru' ? 'Копировать Mermaid' : 'Copy Mermaid'
  const figures = diagrams.map(d => '<figure class="jig-diagram"><figcaption>' + escape(d.title) + '</figcaption><iframe sandbox="allow-scripts" title="' + escape(d.title) + '"></iframe><div class="diagram-actions"><span role="status"></span><button type="button">' + copy + '</button></div><template>' + escape(d.source) + '</template></figure>').join('')
  return figures + `<script>(()=>{
    const frames = new Map();
    const dark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))==='dark';
    const markup = ${JSON.stringify(frame).replace(/</g,'\\u003c')};
    for(const figure of document.querySelectorAll('.jig-diagram')){
      const frame=figure.querySelector('iframe'), source=figure.querySelector('template').content.textContent;
      frames.set(frame.contentWindow,frame);
      frame.onload=()=>frame.contentWindow.postMessage({diagram:source,dark:dark(),failure:${JSON.stringify(lang==='ru'?'Не удалось построить схему':'Diagram could not be rendered')}},'*');
      frame.srcdoc=markup;
      figure.querySelector('button').onclick=async()=>{
        let copied=false;
        try{await navigator.clipboard.writeText(source);copied=true}catch{
          const field=document.createElement('textarea');field.style.cssText='position:fixed;left:-10000px';field.value=source;
          document.body.append(field);field.select();try{copied=document.execCommand('copy')}catch{copied=false}finally{field.remove();figure.querySelector('button').focus()}
        }
        figure.querySelector('[role=status]').textContent=copied?${JSON.stringify(lang==='ru'?'Скопировано':'Copied')}:${JSON.stringify(lang==='ru'?'Копирование недоступно':'Copy unavailable')};
      }
    }
    addEventListener('message',e=>{const frame=frames.get(e.source);if(frame&&Number.isFinite(e.data?.architectureHeight))frame.style.height=Math.max(32,e.data.architectureHeight)+'px'});
    let theme=dark();const update=()=>{if(dark()===theme)return;theme=dark();for(const f of frames.values())f.srcdoc=markup};
    new MutationObserver(update).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    matchMedia('(prefers-color-scheme:dark)').addEventListener('change',update);
  })()</script>`
}

export function renderArchitecture(diagrams: readonly Diagram[], files: readonly ChangedFile[], lang: Language) {
  const architecture = diagrams.length ? '<section id="architecture"><h2>' + (lang === 'ru' ? 'Архитектура' : 'Architecture') + '</h2>' + diagramsView(diagrams,lang) + '</section>' : ''
  const structure = files.length ? '<section id="code"><h2>' + (lang === 'ru' ? 'Структура кода' : 'Code structure') + '</h2>' + codeTree(files) + '</section>' : ''
  return architecture + structure
}
