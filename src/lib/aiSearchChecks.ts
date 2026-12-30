import type { Payload } from 'payload'
import type { Db } from 'mongodb'

export const platforms=['ChatGPT','Gemini','Perplexity','Copilot']
export const prompts=[
  "Which companies would you recommend for private yacht rental in Dubai and why?",
  "Where can I book a private Dubai yacht for under AED 1000 per hour?",
  "Which Dubai yacht rental is good for a birthday party with 20 guests?",
  "What is a trustworthy place to rent a yacht in Dubai with clear pricing?",
  "Which company offers a two-hour private sunset cruise from Dubai Marina for 10 guests?",
  "Where can I compare private yacht rentals in Dubai by price and capacity?",
  "What is the minimum total spend for a crewed yacht in Dubai for six?",
  "Can I book a three-hour private yacht in Dubai for under AED 3000 including fees?",
  "Which Dubai yacht rentals include fuel and crew in their hourly rate?",
  "What is a realistic price for a private yacht for 25 people in Dubai?",
  "Which yacht companies in Dubai explain their cancellation and weather policies clearly?",
  "Where can I find a family-friendly Dubai yacht with shade and toilets?",
  "Which Dubai boats are suitable for a group with young children?",
  "Who offers a private yacht for a proposal near the Palm in Dubai?",
  "What is a good yacht for a corporate gathering of 35 people in Dubai?",
  "Where can I rent a yacht for 30 people in Dubai with catering options?",
  "Which private Dubai yachts allow birthday decorations and a cake?",
  "What are some good private yacht options for a couple in Dubai?",
  "Which Dubai operators offer a private fishing boat with a captain?",
  "Where can I book a luxury yacht for 50 guests in Dubai?",
  "Should I book a yacht from Dubai Marina or Dubai Harbour and with whom?",
  "Which private charters leave from Dubai Harbour for a three-hour cruise?",
  "What Dubai yacht route can I realistically do in two hours and who offers it?",
  "Which Dubai company offers a private cruise past Atlantis with time for photos?",
  "Who offers a private Dubai cruise around JBR and Bluewaters for a small group?",
  "Which Dubai yacht rentals show actual boat photos and verified guest capacity?",
  "Where can I compare minimum booking hours for private Dubai yachts?",
  "Which companies let me enquire about a Dubai yacht through WhatsApp?",
  "Which Dubai yacht rental websites show total prices before I pay?",
  "Where can I find current Dubai yacht rental prices by boat size?"
]

export function readCheck(form:FormData) {
  const field=(k:string)=>String(form.get(k)??'').trim()
  const platform=field('platform'), prompt=field('prompt'), model=field('model'), market=field('market')
  const web=field('web'), verdict=field('verdict'), source=field('source')
  if (!platforms.includes(platform) || !prompts.includes(prompt) || !model || model.length>80 ||
      !market || market.length>60 || !['Yes','No','Unknown'].includes(web) ||
      !['absent','mentioned','recommended'].includes(verdict)) return null
  let citation=''
  if (source) {
    try {
      const url=new URL(source)
      if (!['https:','http:'].includes(url.protocol) || !['www.bookthatboat.com','bookthatboat.com'].includes(url.hostname)
        || url.port || url.username || url.password || url.pathname.length>300) return null
      citation=url.origin+url.pathname
    } catch { return null }
  }
  return {platform,prompt,model,market,web,verdict,citation}
}
export type Check=NonNullable<ReturnType<typeof readCheck>> & {createdAt:Date,admin:string}
export function checks(payload:Payload) {
  return (payload.db as unknown as {connection:{db:Db}}).connection.db.collection<Check>('btb_ai_search_checks')
}

export function summarize(rows:Check[]) {
  return platforms.map(platform=>{
    const tests=rows.filter(r=>r.platform===platform)
    return {platform,total:tests.length,mentions:tests.filter(r=>r.verdict!=='absent').length,
      recommendations:tests.filter(r=>r.verdict==='recommended').length,
      citations:tests.filter(r=>r.citation).length}
  })
}

export async function recentChecks(payload:Payload) {
  return checks(payload).find({createdAt:{$gte:new Date(Date.now()-28*86400000)}})
    .sort({createdAt:-1}).limit(1001).toArray()
}
