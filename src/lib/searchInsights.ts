export type PublicBoat = {
  id?: string
  name?: string
  slug?: string
  archived?: boolean
  price?: number
  salePrice?: number
  minHours?: number
  location?: unknown
  media?: unknown
  boatSpecifications?: { length?: string, capacity?: number, description?: string }
}

export function inspectFleet(boats: PublicBoat[]) {
  const active = boats.filter(b=>!b.archived)
  const slugs = new Map<string,number>()
  const descriptions = new Map<string,number>()
  const clean = (v?: string) => String(v||'').trim().toLowerCase().replace(/\s+/g,' ')
  for (const b of active) {
    const slug=clean(b.slug), description=clean(b.boatSpecifications?.description)
    slugs.set(slug,(slugs.get(slug)||0)+1)
    descriptions.set(description,(descriptions.get(description)||0)+1)
  }
  return active.map(b=>{
    const issues:string[]=[]
    const slug=clean(b.slug), spec=b.boatSpecifications
    const description=clean(spec?.description)
    if (!b.name?.trim()) issues.push('Missing name')
    if (!/^[a-z0-9_-]+$/.test(slug)) issues.push('Missing or invalid public slug')
    else if (slugs.get(slug)!>1) issues.push('Duplicate public slug')
    if (!(Number(b.price)>0)) issues.push('Missing hourly rate')
    if (Number(b.salePrice)>0 && Number(b.salePrice)>=Number(b.price)) issues.push('Check sale price')
    if (!(Number(b.minHours)>0)) issues.push('Missing minimum hours')
    if (!(Number(spec?.capacity)>0)) issues.push('Missing capacity')
    if (!b.location) issues.push('Missing departure')
    if (!b.media) issues.push('Missing cover image')
    if (!description) issues.push('Missing description')
    else if (descriptions.get(description)!>1) issues.push('Identical description on another listing')
    const opening=description.replace(/<[^>]*>/g,' ').trim().split(/[\n!?]|\.\s/)[0].slice(0,180)
    const length=String(spec?.length||'').trim().match(/^(\d+(?:\.\d+)?)\s*(?:ft\.?|feet|foot|['’])?$/i)
    const stated=opening.match(/\b(\d+(?:\.\d+)?)\s*[-–]?\s*(?:ft|foot|feet)\b[ -]+(?:\w+[ -]+){0,3}(?:yacht|boat|catamaran|cruiser)\b/i)
    if (!spec?.length) issues.push('Missing length')
    if (length && stated && Math.abs(Number(length[1])-Number(stated[1]))>1)
      issues.push('Length '+length[1]+' ft, description '+stated[1]+' ft')
    return {id:b.id,name:b.name || slug || 'Unnamed boat',slug,issues}
  })
}

export function monthPrices(boats:PublicBoat[], date=new Date()) {
  const rates=new Map<string,number>()
  for (const b of boats) {
    const slug=String(b.slug||'').trim().toLowerCase()
    if (!b.archived && b.name && /^[a-z0-9_-]+$/.test(slug) && Number(b.price)>0 &&
        Number.isFinite(Number(b.price)) && Number(b.minHours)>0 && Number(b.boatSpecifications?.capacity)>=1)
      rates.set(slug,Number(b.price))
  }
  const prices=[...rates.values()].sort((a,b)=>a-b)
  const count=prices.length
  if (!count) return null
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dubai'}).format(date)
  return {month:day.slice(0,7),day,count,
    mean:Number((prices.reduce((sum,n)=>sum+n,0)/count).toFixed(2)),
    median:(prices[Math.floor((count-1)/2)]+prices[Math.floor(count/2)])/2}
}
