const $=id=>document.getElementById(id)
const say=(message,tone='')=>{$('status').textContent=message;$('status').dataset.tone=tone}
let previewUrl
function preview(file){
  if(previewUrl)URL.revokeObjectURL(previewUrl)
  previewUrl=file?URL.createObjectURL(file):undefined
  const image=$('preview')
  if(previewUrl)image.src=previewUrl
  else image.removeAttribute('src')
  image.hidden=!previewUrl
  if($('placeholder'))$('placeholder').hidden=!!previewUrl
}
if(document.querySelector('main').dataset.mobile==='true'){
  const token=location.hash.slice(1)
  let file
  function select(event){
    const next=event.target.files[0]
    event.target.value=''
    if(!next)return
    if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>5_000_000||!next.size){
      say('Choose a JPEG, PNG, or WebP image up to 5 MB. If your camera uses HEIC, upload a JPEG instead.')
      return
    }
    file=next
    preview(file)
    $('send').hidden=false
    $('send').disabled=!token
    $('take').textContent='Retake'
    $('choose').textContent='Replace Photo'
    say('To retake or replace, choose another photo before sending.')
  }
  $('camera').onchange=$('upload').onchange=select
  $('take').onclick=()=>$('camera').click()
  $('choose').onclick=()=>$('upload').click()
  $('take').disabled=$('choose').disabled=!token
  if(!token)say('Scan the QR code from the desktop to start.','error')
  else say('Take or upload a dummy photo.')
  $('send').onclick=async()=>{
    $('send').disabled=true
    $('take').disabled=$('choose').disabled=true
    say('Sending photo...')
    try{
      const response=await fetch('/upload',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type},body:file})
      const message=await response.text()
      say(response.status===410?'Session ended. Scan a fresh QR code.':message,response.ok?'success':'error')
      if(response.ok||response.status===410){
        file=undefined
        $('send').hidden=true
        $('take').hidden=$('choose').hidden=true
        if(response.status===410)preview()
        return
      }
    }catch{say('Could not reach the desktop. Check Wi-Fi and try again.')}
    $('take').disabled=$('choose').disabled=false
    $('send').disabled=false
  }
}else{
  let active,timer
  function finish(message,tone=''){
    active=undefined
    clearTimeout(timer)
    $('pair').hidden=true
    $('fallback').hidden=true
    $('fallback').value=''
    $('qr').removeAttribute('src')
    $('start').hidden=false
    $('start').textContent=tone==='success'?'Capture Again':'Capture with Phone'
    $('start').disabled=false
    say(message,tone)
  }
  async function poll(session){
    if(active!==session)return
    const remaining=Math.max(0,Math.ceil((session.expiresAt-Date.now())/1000))
    $('countdown').textContent=[Math.floor(remaining/60),remaining%60].map(value=>String(value).padStart(2,'0')).join(':')
    $('progress').value=Math.min($('progress').max,remaining)
    if(!remaining){finish('Session expired. Start a new capture.','error');return}
    try{
      const result=await fetch('/session/'+session.id)
      if(active!==session)return
      if(result.status===410){finish('Session expired or canceled. Start a new capture.','error');return}
      if(result.status===200){
        const file=await result.blob()
        if(active!==session)return
        preview(file)
        $('clear').hidden=false
        finish('Photo received.','success')
        await fetch('/session/'+session.id,{method:'DELETE'}).catch(()=>{})
        return
      }
      if(result.status!==204)throw Error('Relay error')
      say('Waiting for photo...')
    }catch{if(active===session)say('Connection interrupted. Retrying...')}
    if(active!==session)return
    if(Date.now()>=session.expiresAt){finish('Session expired. Start a new capture.','error');return}
    timer=setTimeout(()=>poll(session),1000)
  }
  $('start').onclick=async()=>{
    $('start').disabled=true
    preview()
    $('clear').hidden=true
    try{
      const response=await fetch('/session',{method:'POST'})
      if(!response.ok)throw Error('Could not start')
      active=await response.json()
      $('qr').src=active.qr
      $('progress').max=Math.max(1,Math.ceil((active.expiresAt-Date.now())/1000))
      $('wifi').textContent=new URL(active.url).hostname==='127.0.0.1'?
        'Loopback only. Open the copied link on this computer.' :
        'Connect your phone to the same Wi-Fi and scan the QR code.'
      $('copy').textContent='Copy Link'
      $('start').hidden=true
      say('Waiting for photo...')
      $('pair').hidden=false
      void poll(active)
    }catch{finish('Could not start a session. Check that the relay is running.')}
  }
  $('copy').onclick=async()=>{
    const session=active
    if(!session)return
    try{
      await navigator.clipboard.writeText(session.url)
      if(active===session)$('copy').textContent='Link Copied'
    }catch{
      if(active!==session)return
      const fallback=$('fallback')
      fallback.value=session.url
      fallback.hidden=false
      fallback.focus()
      fallback.select()
    }
  }
  $('cancel').onclick=()=>{
    const session=active
    finish('Session canceled.')
    if(session)void fetch('/session/'+session.id,{method:'DELETE'}).catch(()=>{})
  }
  $('clear').onclick=()=>{preview();$('clear').hidden=true;say('Preview cleared.')}
}
