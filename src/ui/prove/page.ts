import type { Combo } from '../matrix'
import { auditErrors, failuresOf, pixelPercent, type AuditFinding, type ProveResult } from './result'
import type { Report } from './report'
import { SCRIPT, STYLE } from './viewer'
import { acceptanceView, escapeHtml as html } from './acceptance-view'
import { renderArchitecture } from './architecture'

function relativeAsset(path?: string) {
  if (!path || !/(?:\.png|(?:^|\/)[^.\/]+)$/i.test(path) || /[:\\\x00-\x1f]/.test(path)) return ''
  const parts = path.split('/')
  return parts.some(part => !part || part === '..' || part === '.') ? '' : parts.map(encodeURIComponent).join('/')
}

const size = (combo: Combo) => combo.width + (combo.height ? ' × ' + combo.height : '') + ' px'

function targetName({ target }: AuditFinding) {
  const id = target.testid ? 'testid=' + target.testid : target.name ?? target.text ?? target.selector
  return target.role ? target.role + ' ' + id : id
}

const fold = (title: string, content: string) => content ? `<details><summary>${html(title)}</summary>${content}</details>` : ''
const link = (path: string, title: string) => path ? `<a href="${path}">${html(title)}</a>` : ''
const range = (name: string, title: string, start: number, min: number, max: number) =>
  `<label>${title} <input name="${name}" type="range" min="${min}" max="${max}" value="${start}"><output>${start}%</output></label>`

export const renderPage = (result: ProveResult, deviations: string | undefined, report: Report, asset = relativeAsset, embeddedAssets = ''): string => {
  const ru = report.lang === 'ru'
  const t = (en: string, russian: string) => ru ? russian : en
  const label = (id: string) => report.labels.get(id) ?? id
  const missing = t('No data', 'Нет данных')
  const frames = result.combos.flatMap(({ combo, states }) => states.map(state => {
    const screen = report.screens.get(state.state) ?? combo.target
    const resolution = [combo.target, size(combo), combo.locale].filter(Boolean).join(' · ')
    const theme = label(combo.theme)
    const title = [label(screen), label(state.state), resolution, theme].join(' · ')
    return { combo, state, screen, resolution, theme, title }
  }))
  const errors = result.combos.reduce((sum, combo) => sum + auditErrors(combo), 0)
  const failures = result.combos.flatMap(combo => failuresOf(combo).map(reason => combo.id + ' · ' + reason))
  const warnings = frames.flatMap(({ state }) => state.audits).reduce((sum, audit) => sum + audit.warnings, 0)
  const groups = new Map<string, { finding: AuditFinding; examples: number[] }>()
  const issues = [...result.notes, ...result.skipped.map(item => item.id + ' · ' + item.why)]
  const shots = frames.filter(({ state }) => asset(state.shot)).length
  const compared = frames.filter(({ state }) => state.diffs.length).length
  const manual = result.manual.map(item => `<code>${html(item.name)}</code> (${html(item.runtime)} ${html(item.widths.join(', '))})`).join(', ')
  const articles = frames.map(({ combo, state, screen, resolution, theme, title }, i) => {
    const shot = asset(state.shot)
    const resultTitle = t('Capture', 'Снимок')
    const refTitle = t('Reference', 'Макет')
    const attrs = Object.entries({
      screen: [screen, label(screen)], state: [state.state, label(state.state)],
      resolution: [resolution, resolution], theme: [combo.theme, theme],
    }).map(([key, pair]) => `data-${key}="${html(pair[0] ?? '')}" data-${key}-label="${html(pair[1] ?? '')}"`).join(' ')
    const details = state.audits.map(audit => {
      const rows = audit.findings.map(finding => {
        const { rule, severity, detail } = finding
        const key = JSON.stringify([rule, severity, detail])
        const group = groups.get(key) ?? { finding, examples: [] }
        group.examples.push(i)
        groups.set(key, group)
        return `<tr><td>${html(rule)}</td><td class="sev-${html(severity)}">${html(severity)}</td><td><code>${html(targetName(finding))}</code></td><td>${html(detail)}</td></tr>`
      }).join('')
      return `<p>${html(audit.kind)} · ${t('Scanned','Проверено элементов')} ${html(String(audit.scanned ?? '—'))} ${link(asset(audit.shot), t('Annotated shot','Снимок с отметками'))}</p>
        ${audit.note ? '<pre>' + html(audit.note) + '</pre>' : ''}
        ${rows ? `<div class="scroll"><table><thead><tr><th>${t('Rule','Правило')}</th><th>${t('Level','Уровень')}</th><th>${t('Target','Элемент')}</th><th>${t('Evidence','Данные')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}`
    }).join('')
    const views = (state.diffs.length ? state.diffs : [undefined]).map(diff => {
      const ref = asset(diff?.reference)
      const compare = ref && diff ? `${link(ref, refTitle + ' ' + diff.n)} ${range('split',refTitle + ' ↔ ' + resultTitle,50,0,100)}` : ''
      const overlay = ref ? `<img class="overlay" src="${ref}" alt="${refTitle}" loading="lazy"><span class="line"></span>` : ''
      const map = diff ? fold(t('Difference map','Карта различий') + ' · ' + pixelPercent(diff) + '% · ' + diff.differing + ' / ' + diff.total,link(asset(diff.map), t('Open map','Открыть карту'))) : ''
      return shot ? `<div class="row">${link(shot,resultTitle)}${compare}</div>
        <figure tabindex="0" aria-label="${html(title)}"><div class="canvas"><img src="${shot}" alt="${html(title)}" loading="lazy">${overlay}</div></figure>${map}` : ''
    }).join('')
    issues.push(...state.referenceNotes.map(note => title + ' · ' + note))
    const mismatch = state.referenceNotes.filter(note => note.includes('≠'))
    const geometry = mismatch.length ? `<p class="warn">${t('Different dimensions. Comparison skipped.', 'Размеры отличаются. Сравнение пропущено.')} ${html(mismatch.join(', '))}</p>` : ''
    const info = [combo.target, size(combo).replace('×','x'),combo.input,t('theme ','тема ') + combo.theme,combo.locale].filter(Boolean).join(' · ')
    return `<article id="frame-${i}" tabindex="-1" ${attrs}${i ? ' hidden' : ''}>
      ${state.failure ? '<p class="error">' + html(state.failure) + '</p>' : ''}
      ${geometry}${views}${fold(t('Audit details','Подробности проверки'), '<small>' + html(info) + '</small>' + details)}</article>`
  }).join('')
  const problems = [...groups.values()].sort((a,b) => b.examples.length - a.examples.length).map(({ finding, examples }) => {
    const links = [...new Set(examples)].map(i => `<a data-frame="${i}" href="#frame-${i}">${html(frames[i]?.title ?? '')}</a>`).join('<br>')
    const rule = finding.rule === 'contrast' ? t('Contrast','Контраст') : finding.rule
    const ratio = finding.rule === 'contrast' ? /^([\d.]+:1), below ([\d.]+:1)/.exec(finding.detail) : null
    const title = ratio ? ratio[1] + t(' below ', ' при норме ') + ratio[2] : finding.detail
    const level = finding.severity === 'error' ? t('Error · ','Ошибка · ') : ''
    return fold(`${level}${rule} × ${examples.length} · ${title}`, (ratio ? '<p>' + html(finding.detail) + '</p>' : '') + links)
  }).join('')
  const failed = errors || failures.length || result.exactFailed
  const incomplete = !shots || issues.length || manual
  const headline = failed ? t('Checks failed','Есть ошибки') : incomplete ? t('Some checks remain open','Проверка неполная') :
    warnings ? t('Review the warnings','Есть предупреждения') : t('No audit errors','Ошибок аудита нет')
  const filters = Object.entries({screen:t('Screen','Экран'),state:t('State','Состояние'),resolution:t('Resolution','Разрешение'),theme:t('Theme','Тема')})
    .map(([key,title]) => `<label>${title}<select name="${key}"></select></label>`).join('')
  const acceptance = report.acceptance
  const view = acceptanceView(report, asset)
  const architecture = renderArchitecture(acceptance.diagrams, acceptance.files, report.lang)
  const checks = acceptance.checks.map(check => `<tr><th scope="row">${html(check.title)}</th><td>${html(check.result)}</td><td>${html(check.evidence)}</td></tr>`).join('')
  const checkTable = checks && `<table><thead><tr><th>${t('Check','Проверка')}</th><th>${t('Result','Результат')}</th><th>${t('Evidence','Доказательство')}</th></tr></thead><tbody>${checks}</tbody></table>`
  const sections = [
    ['risks',t('Risks and decisions','Риски и решения'),view.risks],
    ['words',t('Interface text','Тексты интерфейса'),view.wording],
    ['examples',t('Visual changes','Изменения интерфейса'),view.examples],
    ['architecture',t('Architecture','Архитектура'),acceptance.diagrams.length],
    ['code',t('Code structure','Структура кода'),acceptance.files.length],
    ['checks',t('Checks','Проверки'),!result.taskOnly || checks],
  ]
  return `<!doctype html>
<html lang="${report.lang}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(acceptance.title || result.branch)} · ${t('Acceptance report','Приёмка')}</title>
<style>${STYLE}</style>
<header>
<button id="theme-switch" type="button" aria-label="${t('Switch theme','Переключить тему')}">${t('Theme','Тема')} ◐</button>
<h1>${html(acceptance.title || result.branch)}</h1>
${!result.taskOnly ? `<p class="${failed ? 'error' : ''}"><strong>${t('UI verification','Проверка интерфейса')} · ${headline}</strong></p>` : ''}
${acceptance.summary ? '<p>'+html(acceptance.summary)+'</p>' : ''}
</header>
<div class="layout"><nav aria-label="${t('Contents','Содержание')}">${sections.filter(([, , content])=>content).map(([id,title])=>`<a href="#${id}">${title}</a>`).join('')}</nav><main>
${view.risks}${view.wording}${view.examples}
${architecture}
${result.taskOnly ? (checks ? `<section id="checks"><h2>${t('Checks','Проверки')}</h2>${checkTable}</section>` : '') : `<section id="checks"><h2>${t('Checks','Проверки')}</h2>${checkTable}
<div class="row stats">
<span>${t('Captures','Кадры')} <strong>${shots}</strong></span>
<span>${t('Compared','Сравнено с макетом')} <strong>${compared} / ${shots}</strong></span>
<span>${t('Audit errors','Ошибки аудита')} <strong>${errors}</strong></span>
<span class="warn">${t('Warnings','Предупреждения')} <strong>${warnings}</strong></span>
</div>
${failures.map(text => '<p class="error">' + html(text) + '</p>').join('')}
${result.exactFailed ? '<p class="error">' + t('Exact match not proven','Точное совпадение не подтверждено') + '</p>' : ''}
${issues.some(text => text.includes('≠')) ? '<p class="warn">' + t('Dimensions differ. Incompatible pairs excluded.', 'Размеры отличаются. Пары с разной геометрией исключены.') + '</p>' : ''}
${result.skipped.length ? '<p class="warn">' + t('Missing combinations','Нет результатов по комбинациям') + ' · ' + result.skipped.length + '</p>' : ''}
${manual ? '<p>' + t('Check manually','Проверить вручную') + ' · ' + manual + '</p>' : ''}
<p><b>${t('Independent UI review','Независимое UI-ревью')}</b> · ${html(report.review || missing)}</p>
<p><b>${t('Static comparison','Статическая сверка')}</b> · ${html(report.mockup || missing)}</p>
${report.decisions ? '<p><b>' + t('Decisions','Решения') + '</b> · ' + html(report.decisions) + '</p>' : ''}
${fold(t('Deviations and decisions','Отклонения и решения'), deviations ? '<pre>' + html(deviations) + '</pre>' : '')}
${fold(t('Audit findings','Замечания проверки'),problems)}
${fold(t('Skipped and notes','Пропуски и примечания') + ' · ' + issues.length,issues.map(text => '<p>' + html(text) + '</p>').join(''))}
</section>`}
${frames.length ? `<section><details class="captures"${view.examples ? '' : ' open'}><summary>${t('All captures','Все кадры')} · ${shots}</summary><div class="filters">${filters}</div>
<div class="row">${range('zoom',t('Zoom','Масштаб'),100,50,300)}<small id="current" aria-live="polite"></small></div>
${articles}</details></section>` : ''}
<footer><small>${html(result.branch)} · ${html(result.generatedAt)}</small>
${fold(t('Sources','Источники'),html([result.reference,result.root,result.tree].filter(Boolean).join(' · ')))}</footer></main></div>
${view.dialog}
${embeddedAssets}
<script>${SCRIPT}</script>
</html>`
}
