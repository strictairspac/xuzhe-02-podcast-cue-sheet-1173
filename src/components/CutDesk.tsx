import { useState } from 'react'
import type { CutRange } from '../core/types'
import { isRemoved, normalizeCuts, removedDuration, toFinalTime } from '../core/cuts'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'
import { scenarios } from '../domain/controls'
import { numberLabel } from '../core/workspace'

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export default function CutDesk() {
  const { cuts, items, role } = useWorkspace()
  const [draft, setDraft] = useState<{ start: string; end: string; note: string }>({ start: '', end: '', note: '' })
  const [error, setError] = useState('')
  const editable = role === 'operator'
  const duration = Number(scenarios[0].values.duration)
  const merged = normalizeCuts(cuts, duration)
  const affected = items.filter(item => {
    const raw = Number(item.values.at)
    return Number.isFinite(raw) && isRemoved(raw, merged)
  })
  const affectedAnchors = items.filter(item => {
    const silence = Number(item.values.silence)
    return Number.isFinite(silence) && isRemoved(silence, merged)
  })

  function submit() {
    const message = workspace.saveCut({ id: '', start: Number(draft.start), end: Number(draft.end), note: draft.note })
    setError(message)
    if (!message) setDraft({ start: '', end: '', note: '' })
  }

  return <section className="panel cut-desk">
    <div className="actions">
      <h2>删剪区间（原音轨时间码）</h2>
      <StatusPill tone={editable ? 'good' : 'neutral'}>{editable ? '可录入' : '仅查看'}</StatusPill>
    </div>
    <p>区间按原音轨秒数录入；成片章节自动改按成片时间排列，删到的标记退出编排、删到的静音锚不参与吸附。</p>
    {editable && <form className="cut-form" noValidate onSubmit={event => { event.preventDefault(); submit() }}>
      <label className="field"><span>起点<small>s</small></span>
        <input type="number" min={0} max={3600} step={1} value={draft.start} placeholder="如 120"
          onChange={event => setDraft({ ...draft, start: event.target.value })} /></label>
      <label className="field"><span>终点<small>s</small></span>
        <input type="number" min={0} max={3600} step={1} value={draft.end} placeholder="如 128"
          onChange={event => setDraft({ ...draft, end: event.target.value })} /></label>
      <label className="field cut-note"><span>口误说明</span>
        <input value={draft.note} placeholder="剪掉的口误内容" onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
      <Button primary type="submit">录入删剪</Button>
      {error && <p className="feedback" role="alert">{error}</p>}
    </form>}
    {merged.length ? <div className="table-scroll">
      <table aria-label="删剪区间">
        <thead><tr><th>原音轨起点</th><th>原音轨终点</th><th>删去</th><th>成片衔接点</th><th>说明</th>{editable && <th>操作</th>}</tr></thead>
        <tbody>{merged.map(cut => <tr key={cut.start + '-' + cut.end}>
          <td>{clock(cut.start)}（{numberLabel(cut.start)} s）</td>
          <td>{clock(cut.end)}（{numberLabel(cut.end)} s）</td>
          <td>{numberLabel(cut.end - cut.start)} s</td>
          <td>{clock(toFinalTime(cut.start, merged))}</td>
          <td>{cut.note || '—'}</td>
          {editable && <td><Button className="small-button" onClick={() => setError(workspace.removeCuts(cut.mergedIds))}>删除</Button></td>}
        </tr>)}</tbody>
      </table>
    </div> : <div className="empty">还没有删剪区间，章节按原音轨时间编排。</div>}
    <p className="cut-summary">合计删去 <strong>{numberLabel(removedDuration(merged, duration))}</strong> 秒 ·
      成片约 <strong>{clock(Math.max(0, duration - removedDuration(merged, duration)))}</strong> ·
      受影响标记 {affected.length} 处{affected.length ? `（${affected.map(item => item.name).join('、')}）` : ''} ·
      失效静音锚 {affectedAnchors.length} 处
    </p>
  </section>
}
