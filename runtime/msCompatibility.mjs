import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

function executableVersion(exe) {
  if(process.platform!=='win32'||!fs.statSync(exe,{throwIfNoEntry:false})?.isFile())return ''
  // Read Windows version resources only. The selected path is data, never PowerShell code.
  const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  const command="$v=[Diagnostics.FileVersionInfo]::GetVersionInfo($env:MOLNEST_MS_EXE); "+
    "if($v.ProductMajorPart -gt 0){'{0}.{1}' -f $v.ProductMajorPart,$v.ProductMinorPart} "+
    "elseif($v.FileMajorPart -gt 0){'{0}.{1}' -f $v.FileMajorPart,$v.FileMinorPart}"
  return execFileSync(ps,['-NoProfile','-NonInteractive','-Command',command],{
    env:{...process.env,MOLNEST_MS_EXE:exe},windowsHide:true,encoding:'utf8',
    timeout:2500,stdio:['ignore','pipe','ignore']
  }).trim()
}

// Version identity only. Neither the runner nor a matching version verifies any module or license.
export function msCompatibility(installRoot,readVersion=executableVersion) {
  const unknown={version:'',level:'unknown',source:'unknown'}
  if(!installRoot)return unknown
  let version,source
  try {
    if(!fs.statSync(installRoot,{throwIfNoEntry:false})?.isDirectory())return unknown
    version=readVersion(path.resolve(installRoot,'bin/MatStudio.exe'))
    source='MatStudio.exe'
  } catch { /* Version metadata may be inaccessible or PowerShell disabled. */ }
  if(!/^\d+\.\d+$/.test(version)){
    const name=path.win32.basename(installRoot)
    const match=/^(?:BIOVIA\s+)?(?:Materials\s*Studio|MS)\s*(20\d{2}|\d{1,2}\.\d+)(?:\.\d+){0,2}$/i.exec(name)
    if(!match)return unknown
    version=match[1]
    source='directory'
  }
  return {version,level:version==='23.1'?'reference':'other',source}
}
