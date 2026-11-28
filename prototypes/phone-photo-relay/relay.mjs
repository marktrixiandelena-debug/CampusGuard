import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { parseArgs } from 'node:util'
import { createSocket } from 'node:dgram'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import QRCode from 'qrcode'

const limit = 5_000_000
const browserScript = readFileSync(new URL('./client.js', import.meta.url))
const style = readFileSync(new URL('./style.css', import.meta.url))
const desktop = `<div id="pair" hidden><img id="qr" alt="Scan to open the phone capture page"><h2>Scan with your phone</h2><p id="wifi">Connect your phone to the same Wi-Fi and scan the QR code.</p><progress id="progress" aria-label="Session time remaining"></progress><p>Session expires in <span id="countdown"></span></p><div class="actions"><button id="copy" type="button">Copy Link</button><button id="cancel" type="button">Cancel Capture</button></div><input id="fallback" aria-label="Capture link" readonly hidden></div><p id="status" role="status"></p><img id="preview" alt="Received photo" hidden><div class="actions"><button id="start" class="primary" type="button">Capture with Phone</button><button id="clear" type="button" hidden>Clear</button></div>`
const phone = `<p id="status" role="status"></p><div class="photo-area"><div id="placeholder"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3"/></svg><h2>Capture a photo</h2><p>Position the item clearly.</p></div><img id="preview" alt="Selected photo" hidden></div><input id="camera" type="file" accept="image/*" capture="environment" hidden><input id="upload" type="file" accept="image/jpeg,image/png,image/webp" hidden><div class="actions"><button id="take" class="primary" type="button">Take Photo</button><button id="choose" type="button">Upload Photo</button><button id="send" class="primary" type="button" hidden>Send to Desktop</button></div><p>JPEG, PNG, or WebP up to 5 MB.</p>`
const page = mobile => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phone Photo Relay</title><link rel="stylesheet" href="/style.css"></head><body><main data-mobile="${mobile}"><header><h1>${mobile?'CampusGuard':'Capture with Phone'}</h1><p>${mobile?'Remote Photo Capture':'Transfer a photo directly from your mobile device.'}</p></header>${mobile?phone:desktop}<p id="notice">Local prototype. Use dummy photos only.</p></main><script type="module" src="/client.js"></script></body></html>`
const token = () => randomBytes(24).toString('base64url')
const png = Buffer.from([137,80,78,71,13,10,26,10])
const imageMatches = (bytes,type) => ({
  'image/jpeg': bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
  'image/png': bytes.subarray(0,8).equals(png),
  'image/webp': bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP',
})[type]

export function createRelay({lanHost='127.0.0.1',ttlMs=300_000}={}){
  let session
  function current(){
    if(session&&session.expiresAt<=Date.now())session=undefined
    return session
  }
  const sweep=setInterval(current,1000)
  sweep.unref()
  const server=createServer({requestTimeout:15000},async(req,res)=>{
    const port=server.address().port
    const localHost='127.0.0.1:'+port
    const captureHost=lanHost+':'+port
    const localOrigin='http://'+localHost
    const captureOrigin='http://'+captureHost
    const send=(status,body='',type='text/plain; charset=utf-8')=>res.writeHead(status,{
      'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    }).end(body)
    const json=(status,body)=>send(status,JSON.stringify(body),'application/json')
    if(![localHost,captureHost].includes(req.headers.host))return send(403,'Use the configured relay address.')
    const path=req.url.split('?')[0]
    const loopback=['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)&&req.headers.host===localHost
    if(req.method==='GET'&&path==='/style.css')return send(200,style,'text/css')
    if(req.method==='GET'&&path==='/client.js')return send(200,browserScript,'text/javascript')
    if(req.method==='GET'&&path==='/capture')return send(200,page(true),'text/html; charset=utf-8')
    if(req.method==='GET'&&path==='/'&&loopback)return send(200,page(false),'text/html; charset=utf-8')
    if(req.method==='POST'&&path==='/upload'){
      if(req.headers.origin!==captureOrigin)return send(403,'Open the QR link on the phone.')
      const entry=current()
      if(!entry||req.headers.authorization!=='Bearer '+entry.uploadToken)return send(410,'This link expired or was canceled. Scan a new QR code.')
      if(entry.uploading||entry.image)return send(409,'A photo has already been sent or is being received.')
      const type=req.headers['content-type']
      if(!['image/jpeg','image/png','image/webp'].includes(type))return send(415,'Choose a JPEG, PNG, or WebP image.')
      const length=Number(req.headers['content-length'])
      if(!Number.isSafeInteger(length)||length<1||length>limit){res.setHeader('Connection','close');return send(413,'Choose an image up to 5 MB.')}
      entry.uploading=true
      try{
        const chunks=[]
        let size=0
        for await(const chunk of req){
          size+=chunk.length
          if(size>limit){res.setHeader('Connection','close');return send(413,'Choose an image up to 5 MB.')}
          chunks.push(chunk)
        }
        if(current()!==entry)return send(410,'This link expired or was canceled.')
        const bytes=Buffer.concat(chunks,size)
        if(size!==length||!imageMatches(bytes,type))return send(415,'Choose a valid JPEG, PNG, or WebP image.')
        entry.image={bytes,type}
        return send(201,'Photo sent to desktop.')
      }catch{
        if(!res.destroyed&&!res.headersSent)send(400,'Upload interrupted. Try again.')
      }finally{entry.uploading=false}
      return
    }
    if(!loopback)return send(403,'Desktop controls are available on the host computer.')
    if(req.method!=='GET'&&req.headers.origin!==localOrigin)return send(403,'Open the desktop relay page first.')
    if(req.method==='POST'&&path==='/session'){
      const entry={id:token(),uploadToken:token(),expiresAt:Date.now()+ttlMs}
      const url=captureOrigin+'/capture#'+entry.uploadToken
      try{
        const qr=await QRCode.toDataURL(url,{margin:2,width:240})
        session=entry
        return json(201,{id:entry.id,expiresAt:entry.expiresAt,url,qr})
      }catch{return send(500,'Could not generate a QR code.')}
    }
    const entry=current()
    if(!entry||path!=='/session/'+entry.id)return send(410,'Session ended.')
    if(req.method==='DELETE'){session=undefined;return send(204)}
    if(req.method==='GET')return entry.image?send(200,entry.image.bytes,entry.image.type):send(204)
    return send(405,'Method not supported.')
  })
  server.once('close',()=>{session=undefined;clearInterval(sweep)})
  return server
}

const isPrivate = host => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
export function selectLanHost(interfaces, override, preferredAddress){
  const candidates=Object.entries(interfaces).flatMap(([name,entries])=>(entries??[])
    .filter(entry=>entry.family==='IPv4'&&!entry.internal&&isPrivate(entry.address))
    .map(entry=>({name,address:entry.address})))
  if(override!==undefined){
    if(override==='127.0.0.1'||candidates.some(entry=>entry.address===override))return override
    throw new Error('Choose a private IPv4 address assigned to this computer.')
  }
  const virtual=/vpn|virtual|vEthernet|hyper-v|wsl|docker|tap|tun|loopback|vmware|vbox|tailscale|zerotier/i
  const physical=entry=>!virtual.test(entry.name)
  const ordered=candidates.filter(physical)
  return (ordered.find(entry=>/wi-fi|wifi|wireless|wlan/i.test(entry.name))??ordered.find(entry=>entry.address===preferredAddress)??ordered[0]??candidates[0])?.address??'127.0.0.1'
}
function defaultRouteAddress(){
  return new Promise(resolve=>{
    const socket=createSocket('udp4')
    const finish=address=>{socket.close();resolve(address)}
    socket.once('error',()=>finish(undefined))
    // Select the default route without sending a datagram.
    socket.connect(9,'192.0.2.1',()=>finish(socket.address().address))
  })
}
function openDesktop(url){
  const [command,args]=process.platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url]]:
    process.platform==='darwin'?['open',[url]]:['xdg-open',[url]]
  const browser=spawn(command,args,{stdio:'ignore',windowsHide:true})
  const failed=()=>console.warn('Could not open the browser automatically. Open '+url+' manually.')
  browser.on('error',failed)
  browser.on('exit',code=>{if(code)failed()})
  browser.unref()
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values}=parseArgs({options:{'lan-host':{type:'string'},port:{type:'string',default:'4174'}}})
  const override=values['lan-host']
  const host=selectLanHost(networkInterfaces(),override,override===undefined?await defaultRouteAddress():undefined)
  const port=Number(values.port)
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Choose a port between 1 and 65535.')
  const relay=createRelay({lanHost:host})
  relay.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port '+port+' is in use. Stop the old relay or pass --port.':error.message);process.exitCode=1})
  relay.listen(port,host==='127.0.0.1'?host:'0.0.0.0',()=>{
    const desktopUrl='http://127.0.0.1:'+port
    console.log('Desktop: '+desktopUrl)
    console.log(host==='127.0.0.1'?'Loopback only. Phone access requires a private LAN address.':'Phone LAN address: http://'+host+':'+port)
    openDesktop(desktopUrl)
  })
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{relay.close();relay.closeAllConnections()})
}
