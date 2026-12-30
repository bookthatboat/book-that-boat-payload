import { platforms, prompts, summarize, type Check } from '@/lib/aiSearchChecks'
import type { Opportunity } from '@/lib/searchProviders'
import styles from './insights.module.css'

export function Opportunities({title,rows}:{title:string,rows:Opportunity[]|null}) {
  if (!rows) return <p>{title} report unavailable. Reload to retry.</p>
  if (!rows.length) return <p>{title} · No matching rows in the returned data.</p>
  return <details className={styles.report} open>
    <summary>{title}</summary>
    <div className={styles.scroll}><table>
      <thead><tr><th>{title}</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Avg. position</th><th>Previous clicks</th><th>Previous position</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th>
        <td>{r.clicks}</td><td>{r.impressions.toLocaleString()}</td><td>{(100*r.clicks/r.impressions).toFixed(2)}%</td>
        <td>{r.position.toFixed(1)}</td><td>{r.previous?.clicks??'—'}</td><td>{r.previous?.position.toFixed(1)??'—'}</td></tr>)}</tbody>
    </table></div>
  </details>
}

export function AiChecks({rows,status}:{rows:Check[]|null,status?:string}) {
  if (!rows) return <p>AI check history unavailable. Reload to retry.</p>
  const tests=rows.slice(0,1000)
  return <section id="ai-checks">
    <h2>AI recommendations and citations</h2>
    <p>Manually checked answers over the last 28 days{rows.length>1000?' (latest 1,000 only)':''}. Each completed test counts once. Mentions include recommendations. A citation requires a direct link to Book That Boat.</p>
    {status==='saved' && <p role="status">Answer recorded.</p>}
    {status==='invalid' && <p role="alert">Check the required fields and use a direct Book That Boat URL or leave the citation blank.</p>}
    {tests.length ? <div className={styles.scroll}><table>
      <thead><tr><th>Platform</th><th>Tests</th><th>Mentions</th><th>Recommendations</th><th>Citations</th></tr></thead>
      <tbody>{summarize(tests).map(r=><tr key={r.platform}><th>{r.platform}</th><td>{r.total}</td>
        <td>{r.total?r.mentions:'—'}</td><td>{r.total?r.recommendations:'—'}</td><td>{r.total?r.citations:'—'}</td></tr>)}</tbody>
    </table></div> : <p>No answers recorded for this period.</p>}
    <details className={styles.report} open={!tests.length}>
      <summary>Record an AI answer</summary>
      <p>Ask the selected question in a fresh chat. Log the answer even when the business is absent. Use the same location and search mode when repeating a test. Do not enter customer details.</p>
      <form action="/api/search-insights/checks" method="post" className={styles.checkForm}>
        <label>Question<select name="prompt" required defaultValue="">
          <option value="" disabled>Select a question</option>{prompts.map(q=><option key={q} value={q}>{q}</option>)}
        </select></label>
        <label>Platform<select name="platform" required defaultValue=""><option value="" disabled>Select a platform</option>{platforms.map(p=><option key={p}>{p}</option>)}</select></label>
        <label>Model or mode<input name="model" maxLength={80} required /></label>
        <label>Location<input name="market" maxLength={60} required /></label>
        <label>Web search used<select name="web" defaultValue="Unknown"><option>Unknown</option><option>Yes</option><option>No</option></select></label>
        <label>Book That Boat in the answer<select name="verdict" required defaultValue="">
          <option value="" disabled>Select the result</option><option value="absent">Absent</option>
          <option value="mentioned">Mentioned only</option><option value="recommended">Recommended</option>
        </select></label>
        <label>Direct citation URL, if present<input name="source" type="url" placeholder="https://www.bookthatboat.com/" /></label>
        <button type="submit">Record answer</button>
      </form>
    </details>
    {!!tests.length && <details className={styles.report}><summary>Latest 30 answers</summary>
      <div className={styles.scroll}><table><thead><tr><th>Dubai time</th><th>Platform</th><th>Question</th><th>Location</th><th>Web search</th><th>Result</th><th>Citation</th></tr></thead>
        <tbody>{tests.slice(0,30).map((r,i)=><tr key={i}><td>{r.createdAt.toLocaleString('en-GB',{timeZone:'Asia/Dubai'})}</td>
          <td>{r.platform} · {r.model}</td><td>{r.prompt}</td><td>{r.market}</td><td>{r.web}</td><td>{r.verdict}</td>
          <td>{r.citation || '—'}</td></tr>)}</tbody></table></div>
    </details>}
  </section>
}
