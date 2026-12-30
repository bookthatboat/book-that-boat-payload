import { AiChecks, Opportunities } from './Reports'
import { recentChecks } from '@/lib/aiSearchChecks'
import { configured, googleAccess } from '@/lib/googleSearchOAuth'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { inspectFleet } from '@/lib/searchInsights'
import { getPublicFleet, getReferralTotals, publicHistory } from '@/lib/searchStore'
import { searchTotals } from '@/lib/searchProviders'
import styles from './insights.module.css'

export const dynamic='force-dynamic'
export const metadata={title:'Search & fleet audit',robots:{index:false,follow:false}}
const aed=(n:number)=>'AED '+n.toLocaleString('en-AE',{maximumFractionDigits:2})
const providers:Record<string,string>={chatgpt:'ChatGPT',gemini:'Gemini',perplexity:'Perplexity',copilot:'Copilot'}

const messages: Record<string,string> = {
  linked:'Google granted access. Check the Google report below for search data.',
  failed:'Google sign-in expired or failed. Reconnect and allow read-only Search Console access.',
  cancelled:'Sign-in cancelled. No connection was changed.',
  property:'Google could not verify property access. Choose an account that manages bookthatboat.com.',
  disconnected:'Google Search Console disconnected.',
  local:'Local access removed. Revoke the app in your Google account settings too.',
}

export default async function SearchInsights({searchParams}:{searchParams:Promise<{google?:string,check?:string}>}) {
  const payload=await getPayload({config:configPromise})
  const {user}=await payload.auth({headers:await headers()})
  if (!user) redirect('/admin/login?redirect=/admin/search-insights')
  if (user.role!=='admin') notFound()
  const [boats,channels,search,months,checks]=await Promise.all([
    getPublicFleet(payload),getReferralTotals(payload),searchTotals(()=>googleAccess(payload)),publicHistory(payload),recentChecks(payload).catch(()=>null),
  ])
  const {google:status,check}=await searchParams
  const report=search[0].details
  const notice=typeof status==='string' && Object.hasOwn(messages,status) ? messages[status] : null
  const linked=search[0].state!=='Not connected'
  const audit=inspectFleet(boats)
  const flagged=audit.filter(row=>row.issues.length).sort((a,b)=>b.issues.length-a.issues.length)
  const leads=channels.reduce((n,c)=>n+c.leads,0)
  const booked=channels.reduce((n,c)=>n+c.confirmed,0)
  const value=channels.reduce((n,c)=>n+c.value,0)
  return <main className={styles.page}>
    <a href="/admin">← Dashboard</a>
    <h1>Search &amp; fleet audit</h1>
    <p>Last 30 days by enquiry creation date · Updated {new Date().toLocaleString('en-GB',{timeZone:'Asia/Dubai'})} Dubai time</p>
    <div className={styles.grid}>
      <section>AI referrals<strong>{leads}</strong></section>
      <section>Confirmed bookings<strong>{booked}</strong></section>
      <section>Confirmed value<strong>{aed(value)}</strong></section>
      <section><a href="#audit">Listings to check</a><strong>{flagged.length} / {audit.length}</strong></section>
    </div>
    <h2>AI referral sources</h2>
    <p>Only bookings with a recorded browser referral appear here. Missing consent and hidden referrers can leave visits unattributed. Confirmed value excludes balance-due trips and may differ from cash collected.</p>
    <div className={styles.scroll}><table><thead><tr><th>Source</th><th>Enquiries</th><th>Confirmed</th><th>Conversion</th><th>Value</th></tr></thead>
      <tbody>{channels.map(c=><tr key={c._id}><th>{providers[c._id]}</th><td>{c.leads}</td><td>{c.confirmed}</td>
        <td>{c.leads?(100*c.confirmed/c.leads).toFixed(1)+'%':'—'}</td><td>{aed(c.value)}</td></tr>)}</tbody>
    </table></div>
    <h2>Search performance</h2>
    <p>Search clicks and impressions include general searches. They do not measure AI recommendations.</p>
    <div className={styles.grid}>{search.map((s,i)=><section key={i}>
      <a href={i?'https://www.bing.com/webmasters/':'https://search.google.com/search-console'}>{i?'Bing Webmaster Tools':'Google Search Console'}</a>
      <strong>{s.clicks===undefined?s.state:s.clicks.toLocaleString()+' clicks'}</strong>
      {s.impressions!==undefined && <p>{s.impressions.toLocaleString()} impressions · {s.from} to {s.to}</p>}
    </section>)}</div>
    {notice && <p role="status">{notice}</p>}
    {configured() ? <form action="/api/search-console/google" method="post">
      <p>Share read-only Google Search Console reports with Book That Boat admins.</p>
      <button type="submit" name="action" value="connect">{linked?'Reconnect Google':'Connect Google Search Console'}</button>
      {linked && <> <button type="submit" name="action" value="disconnect">Disconnect Google</button></>}
    </form> : <p>Google sign-in needs an OAuth client ID and secret in the backend settings.</p>}
    {report && <section>
      <h2>Google search opportunities</h2>
      <p>{search[0].from} to {search[0].to} compared with {report.priorFrom} to {report.priorTo}. Updated when this page loads. Queries and pages are independent reports.</p>
      <p>At least 50 impressions and under 1% CTR. Positions 1–20 come first, then higher impressions. Review the search snippet for first-page results and content relevance for lower rankings. A dash means earlier data is unavailable.</p>
      <p>Up to 12 matches per report from the first 1,000 rows Google returns. Some queries are hidden.</p>
      <Opportunities title="Queries" rows={report.queries} />
      <Opportunities title="Pages" rows={report.pages} />
    </section>}
    <AiChecks rows={checks} status={check} />
    <h2 id="audit">Fleet issues</h2>
    <p>Active listings only. Open a record to check the supplier details before editing. Refresh after saving.</p>
    {flagged.length ? <div className={styles.scroll}><table><thead><tr><th>Yacht</th><th>Review</th></tr></thead>
      <tbody>{flagged.map(row=><tr key={row.id}><th><a href={'/admin/collections/boats/'+row.id}>{row.name}</a></th><td>{row.issues.join(' · ')}</td></tr>)}</tbody>
    </table></div> : <p>{audit.length?'No issues detected by these checks.':'No active listings found.'}</p>}
    <h2>Monthly price archive</h2>
    <p>{months.length ? months.map(m=>m.day+' · '+m.count+' listings · median '+aed(m.median)+'/h').join(' | ') : 'No snapshots yet. Check BTB_MONTHLY_PRICES in the Payload environment.'}</p>
  </main>
}
