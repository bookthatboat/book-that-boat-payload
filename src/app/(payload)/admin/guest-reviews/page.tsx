import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import { bookingStudy, candidates, dubaiDay, log, reviewLink, totals } from '@/lib/guestDesk'
import css from './desk.module.css'

export const dynamic='force-dynamic'
export const metadata={title:'Guest reviews and research',robots:{index:false,follow:false}}
const api='/api/guest-reviews'

export default async function Desk({searchParams}:{searchParams:Promise<{result?:string}>}) {
  const p=await getPayload({config})
  const {user}=await p.auth({headers:await headers()})
  if(!user) redirect('/admin/login?redirect=/admin/guest-reviews')
  if(user.role!=='admin') notFound()
  const [trips,months,counts,sent]=await Promise.all([
    candidates(p),bookingStudy(p),totals(p).find().sort({_id:-1}).limit(370).toArray(),
    log(p).countDocuments({state:'sent',sentAt:{$gte:new Date(Date.now()-30*86400000)}}),
  ])
  const {result}=await searchParams
  const history=counts.filter((c,i)=>!i||counts[i-1]._id.slice(0,7)!==c._id.slice(0,7)).slice(0,12)
  return <main className={css.desk}>
    <a href="/admin">Dashboard</a> · <a href="/admin/search-insights">AI referrals</a> · <a href="#research">Booking research</a>
    <h1>Google reviews</h1>
    {result && <p role="status">{result==='saved'?'Saved. No message was sent by Payload.':'No change. Review the current status before trying again.'}</p>}
    <section>
      <h2>{sent} invitations marked sent in 30 days</h2>
      <p>Enter the public Google review count manually. Each month shows its last recorded count and the change since the previous observation month. These are separate from invitations.</p>
      <form action={api} method="post"><label>Count on {dubaiDay(new Date())} <input name="count" type="number" min="0" max="9999999" required /></label>
        <button name="action" value="count">Save today’s count</button></form>
      {history.map((h,i)=><p key={h._id}>{h._id} · {h.count} reviews {history[i+1] && ' · Change '+(h.count-history[i+1].count).toLocaleString('en',{signDisplay:'always'})}</p>)}
    </section>
    <section id="research">
      <h2>Booking research · internal preview</h2>
      <p>Last 12 full Dubai calendar months by departure. Past confirmed reservations lasting up to 24 hours, excluding recorded cancellations and outstanding balances. These figures do not establish trip completion. Check test and duplicate records before publishing. Months below ten bookings and weekend splits with either group below ten are withheld.</p>
      {months.length ? <table><thead><tr><th>Month</th><th>Bookings</th><th>Mean hours</th><th>Sat/Sun starts</th></tr></thead>
        <tbody>{months.map(m=><tr key={m.month}><td>{m.month}</td><td>{m.n}</td><td>{m.hours}</td><td>{m.weekend}</td></tr>)}</tbody></table> : <p>No publishable months yet.</p>}
    </section>
    <section>
      <h2>Manual review invitations</h2>
      <p>Confirmed bookings that ended in the last 30 days. Check the reservation and contact history first. Invite all eligible guests regardless of feedback. One invitation per phone number. Skip blocks that number in this desk. Email approval is separate.</p>
      {trips.length>500 && <p>Showing the latest 500 only.</p>}
      {!trips.length && <p>No matching bookings.</p>}
      {trips.slice(0,500).map(t=>{
        const e=t.entry
        const ready=!t.blocked && e?.trip===t.trip && e._id===t.key && e.state==='ready' && e.staff===String(user.id)
        const message='Thank you for joining Book That Boat on '+t.day+'. If you would like to share your experience, we welcome an honest Google review. '+reviewLink
        return <article key={t.trip}>
          <a href={'/admin/collections/reservations/'+t.trip} target="_blank" rel="noreferrer">{t.day} · Booking ending {t.trip.slice(-6)}</a>
          <p>{t.blocked?'Hold · check phone or previous email workflow':e?.state==='sent'?'Already asked':e?.state==='skip'?'Do not contact':e&&!ready?'Held by another booking or staff member':'Check trip and permission'}</p>
          {!t.blocked && (!e||ready) && <form action={api} method="post">
            <input type="hidden" name="trip" value={t.trip}/>
            {ready ? <>
              <p>{message}</p>
              <a target="_blank" rel="noreferrer" href={'https://wa.me/'+t.phone+'?text='+encodeURIComponent(message)}>Open WhatsApp draft for …{t.phone.slice(-4)}</a>
              <p>Check the recipient and permission again. Send manually in WhatsApp before marking sent.</p>
              <button name="action" value="sent">I sent it</button>
            </> : <>
              <label><input type="checkbox" name="eligible" value="yes" required/> I verified completion, the recipient, WhatsApp permission, no opt-out and no prior request.</label>
              <button name="action" value="ready">Prepare draft</button>
            </>}
            <button formNoValidate name="action" value="skip">Skip and block number</button>
          </form>}
        </article>
      })}
    </section>
    <section><h2>Reply suggestions</h2><p>Personalise before posting. Keep booking details private.</p>
      <p>Positive · Thank you for sharing what you enjoyed. We’ll pass your kind words on to the crew.</p>
      <p>Concern · Thank you for letting us know. Please contact hello@bookthatboat.com privately with your reference so we can look into what happened.</p>
    </section>
  </main>
}
