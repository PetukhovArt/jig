import type { Report } from './report'

export const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
type Asset = (path?: string) => string

export function acceptanceView(report: Report, asset: Asset) {
  const { risks, wording, examples } = report.acceptance
  const t = (en: string, ru: string) => report.lang === 'ru' ? ru : en
  const section = (id: string, title: string, body: string) => body ? `<section id="${id}"><h2>${title}</h2>${body}</section>` : ''
  const riskList = risks.map(risk => `<div class="risk"><h3>${escapeHtml(risk.title)}</h3><p>${escapeHtml(risk.impact)}</p><dl>${[
    [t('Cause', 'Причина'), risk.cause], [t('Action', 'Что сделать'), risk.action], [t('Evidence', 'Доказательство'), risk.evidence],
  ].filter(([, value]) => value).map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value!)}</dd>`).join('')}</dl></div>`).join('')

  const shots: string[] = []
  function image(path: string | undefined, title: string, notes: {text: string; area: number[]}[] = []) {
    const url = asset(path)
    if (!url) return
    const index = shots.length
    const marks = notes.map((note, i) => {
      const [x,y,w,h] = note.area
      return `<span aria-hidden="true" class="mark" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><b>${i+1}</b></span>`
    }).join('')
    shots.push(`<template id="image-${index}"><span class="picture"><img alt="${escapeHtml(title)}" src="${url}">${marks}</span></template>`)
    return index
  }
  const button = (index: number, title: string, text: string, point?: number) =>
    `<button type="button" class="image-link" data-image="${index}"${point === undefined ? '' : ` data-point="${point}"`} aria-label="${escapeHtml(title)}">${escapeHtml(text)}</button>`
  const words = wording.map(row => {
    const index = image(row.shot, row.component, row.area ? [{ text: row.text, area: row.area }] : [])
    return `<tr><td>${escapeHtml(row.text)}</td><td>${escapeHtml(row.component)}</td><td>${index === undefined ? t('No capture','Нет кадра') : button(index,row.text,t('Open','Открыть'),row.area ? 0 : undefined)}</td></tr>`
  }).join('')
  const wordTable = words && `<table class="word-table"><thead><tr>${[t('Interface text','Текст в интерфейсе'),t('Component / screen','Компонент / экран'),t('Screenshot','Скриншот')].map(title => `<th scope="col">${title}</th>`).join('')}</tr></thead><tbody>${words}</tbody></table>`
  const pairs = examples.map(item => {
    const baseline = item.reference || item.before
    const renderShot = (index: number | undefined, title: string) => `<div><b>${title}</b>${index === undefined
      ? `<p class="warn">${t('Image unavailable','Изображение недоступно')}</p>`
      : `<button type="button" class="thumbnail" data-image="${index}" data-preview aria-label="${title} · ${escapeHtml(item.title)}"></button>`}</div>`
    const result = t('Implementation','Реализация')
    const first = item.reference ? t('Design','Макет') : t('Before','Было')
    const ref = image(baseline,first)
    const shot = image(item.shot,item.title,item.notes)
    return `<div class="example"><h3>${escapeHtml(item.title)}</h3><div class="pair">${baseline ? renderShot(ref,first) : ''}${renderShot(shot,result)}</div>${shot === undefined ? '' : item.notes.map((note,i) => button(shot,note.text,(i+1)+'. '+note.text,i)).join('')}</div>`
  }).join('')
  return {
    risks: section('risks',t('Risks and decisions','Риски и решения'),riskList),
    wording: section('words',t('Interface text','Тексты интерфейса'),wordTable),
    examples: section('examples',t('Visual changes','Изменения интерфейса'),pairs),
    dialog: shots.length ? `${shots.join('')}<dialog id="detail" aria-labelledby="detail-title"><div class="row"><strong id="detail-title"></strong><button type="button" id="close-detail">${t('Close','Закрыть')} ×</button></div><div class="detail-body"></div><label>${t('Zoom','Масштаб')} <input id="detail-zoom" type="range" min="100" max="450" value="100" step="5"></label></dialog>` : '',
  }
}
