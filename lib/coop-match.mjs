// A Co-op fixture has fixed account IDs for both sides; the original home/away
// teams are retained only as compatibility anchors, never for authorization.
export const rosterIds=m=>m?.rosters?[...m.rosters.home,...m.rosters.away]:null
export const containsPlayer=(m,u)=>!!m&&u?.role==='User'&&(m.rosters?rosterIds(m).includes(u.id):[m.home,m.away].includes(u.team))
export const playerSide=(m,u)=>m.rosters?m.rosters.home.includes(u.id)?'home':'away':m.home===u.team?'home':'away'
export function validateRoster(home,away,accounts){
 if(!Array.isArray(home)||!Array.isArray(away)||![1,2,3].includes(home.length)||![1,2,3].includes(away.length)||Math.abs(home.length-away.length)>1||home.length+away.length<3)throw Error('Select 1v2, 2v1, 2v2, 2v3, 3v2 or 3v3.')
 const ids=[...home,...away]
 if(new Set(ids).size!==ids.length||!ids.every(id=>accounts.some(a=>a.id===id&&a.active&&a.role==='User'&&a.team)))throw Error('Select distinct, active players from this community.')
 return {home:[...home],away:[...away]}
}
export const approvalsRequired=m=>Math.max(2,(rosterIds(m)?.length||2)-1)
export const approvalsFor=r=>[...new Set(r.approvals||[r.by])]
export function approveResult(m,r,person){
 if(!containsPlayer(m,person)||r.status!=='Pending'||approvalsFor(r).includes(person.id))throw Error('Only a participant who has not approved may confirm.')
 r.approvals=[...approvalsFor(r),person.id]
 if(r.approvals.length>=approvalsRequired(m)){m.a=r.a;m.b=r.b;r.status='Confirmed'}
 return r.status
}

// Keep existing tenant slugs immutable. New addresses derive from the name, with
// a deterministic collision suffix covering active and archived communities.
export function tenantAddress(name,taken){
 const base=String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36).replace(/-+$/,'')
 const stem=base.length>=2&&/[a-z]/.test(base)?base:'community-'+(base||'arena')
 let candidate=stem
 for(let n=2;taken.has(candidate);n++)candidate=stem.slice(0,39-String(n).length)+'-'+n
 return candidate
}
