// Static, offline preview. No source text, paths, external assets or executable content.
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const amount = value => typeof value === 'number'
  ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
  : escape(value ?? '—')
const formName = code => code === '1040' ? 'Form 1040' : 'Schedule ' + code.slice(9).replace('1a', '1-A')
const needsReview = row => !['input', 'match'].includes(row.status)
const label = value => escape(value.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()))

function table(rows) {
  return `<div class="scroll"><table><thead><tr><th>Form · line</th><th>Concept</th><th>PDF page</th>
    <th>Reported</th><th>Calculated</th><th>Result</th></tr></thead><tbody>${rows.map(row => {
      const [form, line] = row.line.includes(':') ? row.line.split(':') : ['1040', row.line]
      const pages = row.observations.map(r => r.page).join(', ') || '—'
      const amounts = row.observations.map(r => amount(r.dollars)).join('<br>') || 'Missing'
      return `<tr><td>${escape(formName(form))} · <b>${escape(line)}</b></td><td>${label(row.key)}</td>
        <td>${escape(pages)}</td><td>${amounts}</td><td>${amount(row.calculated)}</td>
        <td><span class="${escape(row.status)}">${label(row.status)}</span></td></tr>`
    }).join('')}</tbody></table></div>`
}

function section(result, index) {
  const flagged = result.rows.filter(needsReview)
  const matches = result.rows.filter(r => r.status === 'match').length
  const inputs = result.rows.filter(r => r.status === 'input').length
  const note = result.copy ? `<p class="notice">Compared with packet ${result.copy.comparedWith} ·
    ${escape(result.copy.status)}. Check the source before choosing a copy.</p>` : ''
  return `<section><small>Packet ${index + 1} &nbsp; / &nbsp; PDF pages ${result.pages.join(', ')}</small>
    <h2>${result.year} &nbsp;·&nbsp; ${result.forms.map(f => escape(formName(f))).join(' + ')}</h2>${note}
    ${result.issues.map(i => `<p class="notice">${label(i.reason)} · ${escape(formName(i.form))}${i.side ? ` page ${i.side}` : ''}</p>`).join('')}
    <p class="counts"><b>${flagged.length} for review</b> · ${matches} matched · ${inputs} source inputs</p>
    ${flagged.length ? table(flagged) : ''}
    <details><summary>All ${result.rows.length} amount boxes</summary>${table(result.rows)}</details></section>`
}

export function html(report) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Federal return review</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f4;color:#183633;font:16px/1.55 system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:42px 4%}header{background:#103e39;color:white;padding:32px;border-radius:17px}
small{letter-spacing:.09em;text-transform:uppercase;font-size:12px;font-weight:700}header small{color:#abe6d4}
h1,h2,p{margin:6px 0}h1{font:normal clamp(30px,5vw,46px) Georgia,serif}h2{font-size:22px}
section{background:white;margin:20px 0;border:1px solid #d9e5de;padding:24px;border-radius:16px}
.counts,footer,small{color:#4a6763}.counts{margin-bottom:18px}.counts b{color:#183633}
.scroll{overflow:auto}table{border-collapse:collapse;font-size:14px;width:100%;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:11px;border-bottom:1px solid #e3ebe7}th{background:#eef4f1;white-space:nowrap}
td:first-child,td:last-child{white-space:nowrap}td:nth-child(4),td:nth-child(5),th:nth-child(4),th:nth-child(5){text-align:right}
span,.notice{padding:4px 9px;border-radius:7px;font-weight:600;background:#fff1d7;color:#80521a}
.match{background:#e1f5ea;color:#146244}.input{background:#eaf0fa;color:#37577e}.conflict{background:#ffe7e5;color:#922e2a}
summary{font-weight:650;cursor:pointer;color:#116455;padding:12px 0}footer{font-size:14px}
@media(max-width:650px){main{padding:12px}section,header{padding:16px}}
</style><main><header><small>Form 1040 &nbsp; / &nbsp; Local preview</small><h1>Federal return review</h1>
<p>${report.pages} PDF pages · ${report.pages - report.ignored} recognized · ${report.ignored} skipped</p></header>
${report.unassigned.length ? `<p class="notice">Unassigned pages · ${report.unassigned.join(', ')}</p>` : ''}
${report.returns.map(section).join('') || '<p class="notice">No supported federal return found. Check the year, layout and text layer.</p>'}
<footer><p><b>Difference</b> means the arithmetic disagrees. <b>Conflict</b> means two printed copies disagree.
<b>Review</b> means evidence is missing, ambiguous or invalid.</p>
<p>Only selected federal amount boxes are checked. Inputs, eligibility and external worksheet amounts are not independently verified.
No values have been applied. Keep this report private.</p></footer></main></html>`
}
