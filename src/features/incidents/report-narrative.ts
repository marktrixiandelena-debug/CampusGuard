const tags=new Set(['div','p','br','span','b','strong','i','em','u','font'])
const alignments=['left','center','right','justify']

export function cleanNarrative(html:string){
  const input=document.createElement('template')
  const output=document.createElement('template')
  input.innerHTML=html
  function copy(children:NodeListOf<ChildNode>,parent:Node){
    for(const child of children){
      if(child.nodeType===Node.TEXT_NODE){parent.appendChild(document.createTextNode(child.textContent??''));continue}
      if(!(child instanceof HTMLElement)||['SCRIPT','STYLE','TEMPLATE'].includes(child.tagName))continue
      const tag=child.localName
      if(!tags.has(tag)){copy(child.childNodes,parent);continue}
      const node=document.createElement(tag)
      const align=child.style.textAlign||child.getAttribute('align')||''
      if(alignments.includes(align))node.style.textAlign=align
      if(/^(?:1[0-9]|2[0-9]|3[0-6])px$|^(?:small|medium|large|x-large)$/.test(child.style.fontSize))node.style.fontSize=child.style.fontSize
      if(['bold','700'].includes(child.style.fontWeight))node.style.fontWeight='bold'
      if(child.style.fontStyle==='italic')node.style.fontStyle='italic'
      if(child.style.textDecorationLine==='underline')node.style.textDecorationLine='underline'
      const size=child.getAttribute('size')??''
      if(tag==='font'&&/^[2-5]$/.test(size))node.setAttribute('size',size)
      parent.appendChild(node)
      copy(child.childNodes,node)
    }
  }
  copy(input.content.childNodes,output.content)
  return output.innerHTML
}

export function narrativeFromText(text:string){
  const node=document.createElement('div')
  node.textContent=text
  return node.innerHTML.replace(/\r\n?|\n/g,'<br>')
}
