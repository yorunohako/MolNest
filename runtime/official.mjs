import fs from 'node:fs'
import {z} from './MS-MCP/node_modules/zod/index.js'
export const officialCatalog=JSON.parse(fs.readFileSync(new URL('./MS-MCP/src/official.json',import.meta.url),'utf8'))
const positive=z.number().finite().positive()
export const officialSchema=z.object({
 shared:z.boolean().optional(),libraryInput:z.boolean().optional(),libraryGuest:z.boolean().optional(),
 module:z.enum(['Forcite','Analysis','Sorption','DMol3','CASTEP']).optional(),task:z.string().optional(),inputDocument:z.string().optional(),
 settings:z.record(z.string(),z.union([z.string(),z.number().finite(),z.boolean()])).default({}),
 components:z.array(z.object({inputDocument:z.string(),loading:positive.int().optional(),fugacity:positive.optional(),startKPa:positive.optional(),endKPa:positive.optional()}).strict()).default([])
}).refine(o=>!o.module&&!o.task||Object.hasOwn(officialCatalog[o.module]||{},o.task)&&Object.keys(o.settings).every(k=>Object.hasOwn(officialCatalog[o.module][o.task].settings,k)),'任务或参数不在 MS 23.1 目录中').default({})
export function checkOfficial(p,staged){
 const [host,...components]=p.components
 const o=officialSchema.parse({...p.tasks[0],module:p.module,inputDocument:host.inputDocument,components})
 if(!o.module||p.tasks.length!==1||!o.inputDocument)throw Error('缺少任务或输入')
 const spec=officialCatalog[o.module][o.task]
 const trajectory=/\.xtd$/i.test(o.inputDocument)
 if(!(trajectory?['both','trajectory']:['both','structure']).includes(spec.input)||!trajectory&&!/\.xsd$/i.test(o.inputDocument))throw Error('输入文件类型不符合任务要求')
 if(trajectory){
   const trj=fs.statSync(o.inputDocument.slice(0,-4)+'.trj',{throwIfNoEntry:false})
   if(!trj?.isFile()||!trj.size)throw Error('需要同名 TRJ 轨迹文件')
   if(!staged&&fs.existsSync(p.resultsDir)){
     const s=fs.statfsSync(p.resultsDir)
     if(s.bavail*s.bsize<trj.size)throw Error('轨迹副本所需空间不足')
   }
 }
 checkGuests(o,components)
}
export function checkGuests(o,components){
 if((o.module==='Sorption')!==Boolean(components.length))throw Error('请核对吸附质数量')
 for(const c of components){
   const fields={Locate:['loading'],FixedLoading:['loading'],FixedPressure:['fugacity'],AdsorptionIsotherm:['startKPa','endKPa'],HenryConstant:[]}[o.task]
   if(!/\.xsd$/i.test(c.inputDocument)||fields.some(k=>!c[k])||Object.keys(c).length!==fields.length+1)throw Error('请核对吸附质结构和参数')
 }
}
