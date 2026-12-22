// User-facing units use 1024 bytes per KB and 1024 per successive unit.
export function capacity(bytes){
 if(!Number.isFinite(bytes)||bytes<0)return '—'
 const units=['B','KB','MB','GB','TB','PB']
 let i=0
 while(bytes>=1024&&i<units.length-1){bytes/=1024;i++}
 return Number(bytes.toFixed(2))+' '+units[i]
}
