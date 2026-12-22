import fs from 'node:fs'
import path from 'node:path'

const ascii=s=>/^[\x20-\x7e]+$/.test(s)
export function createWorkDir(jobDir,id){
  let base=fs.realpathSync.native(jobDir)
  if(ascii(jobDir)&&ascii(base)){
    const dir=path.join(jobDir,'Raw')
    fs.mkdirSync(dir)
    return dir
  }
  while(!ascii(base)){
    const parent=path.dirname(base)
    if(parent===base)throw Error('请将 MS 输出位置设为可写的英文路径')
    base=parent
  }
  const pool=path.join(base,'MolNest_Work')
  try{
    fs.mkdirSync(pool,{recursive:true})
    if(fs.lstatSync(pool).isSymbolicLink()||path.relative(pool,fs.realpathSync.native(pool)))throw Error('目录被重定向')
    const dir=path.join(pool,id)
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(jobDir,'MS-workdir.txt'),dir+'\r\n',{flag:'wx'})
    return dir
  }catch(e){
    throw Error('无法创建 MS 工作目录 '+pool+'，请将 MS 输出位置设为可写的英文路径。'+e.message)
  }
}
