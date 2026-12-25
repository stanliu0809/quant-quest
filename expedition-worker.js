/* 網頁版：在瀏覽器裡用 Pyodide 執行同一份 Python 引擎。本機版由 play.py 執行，不會用到這個檔案。 */
'use strict'
const PYODIDE='https://cdn.jsdelivr.net/pyodide/v0.29.3/full/'
let ready
async function boot(files,say){
 say('首次出征，正在準備 Python 引擎（約需下載 20 MB）')
 importScripts(PYODIDE+'pyodide.js')
 const py=await loadPyodide({indexURL:PYODIDE})
 say('正在載入 pandas 與 NumPy')
 await py.loadPackage(['numpy','pandas'])
 py.FS.mkdirTree('/quest/engine');py.FS.mkdirTree('/quest/data')
 for(const f of files){
 const r=await fetch('engine/'+f)
 if(!r.ok)throw Error('找不到回測引擎 '+f+'，請確認 engine 資料夾已一起上傳。')
 py.FS.writeFile('/quest/engine/'+f,await r.text())
 }
 py.runPython("import sys;sys.path.insert(0,'/quest/engine')")
 return py
}
function reason(e){
 const lines=String(e?.message||e).trim().split('\n')
 return lines.at(-1).replace(/^[\w.]*(Error|Exception|Exit): /,'').slice(0,400)
}
onmessage=async({data})=>{
 const say=message=>postMessage({message})
 try{
 ready??=boot(['wfo_tw.py','level2_wfo.py','level3_wfo.py','level4_wfo.py','expedition.py','campaign.py'],say)
 const py=await ready
 py.FS.writeFile('/quest/data/map.csv',new Uint8Array(await data.file.arrayBuffer()))
 const run=py.runPython("import expedition;expedition.run")
 try{postMessage({result:JSON.parse(run('/quest/data/map.csv',JSON.stringify(data.options),say))})}
 finally{run.destroy();py.FS.unlink('/quest/data/map.csv')}
 }catch(e){postMessage({error:reason(e)})}
}
