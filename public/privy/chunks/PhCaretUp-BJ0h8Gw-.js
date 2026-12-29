import{a,i,n,o,r,t}from"./property-CjwmZJkE.js";var e=Object.defineProperty,s=Object.getOwnPropertyDescriptor,c=(a,i,n,o)=>{for(var r=o>1?void 0:o?s(i,n):i,t=a.length-1,c;t>=0;t--)(c=a[t])&&(r=(o?c(i,n,r):c(r))||r);return o&&r&&e(i,n,r),r},l=class extends r{constructor(){super(...arguments),this.size=`1em`,this.weight=`regular`,this.color=`currentColor`,this.mirrored=!1}render(){return i`<svg
      xmlns="http://www.w3.org/2000/svg"
      width="${this.size}"
      height="${this.size}"
      fill="${this.color}"
      viewBox="0 0 256 256"
      transform=${this.mirrored?`scale(-1, 1)`:null}
    >
      ${l.weightsMap.get(this.weight??`regular`)}
    </svg>`}};l.weightsMap=new Map([[`thin`,a`<path d="M210.83,162.83a4,4,0,0,1-5.66,0L128,85.66,50.83,162.83a4,4,0,0,1-5.66-5.66l80-80a4,4,0,0,1,5.66,0l80,80A4,4,0,0,1,210.83,162.83Z"/>`],[`light`,a`<path d="M212.24,164.24a6,6,0,0,1-8.48,0L128,88.49,52.24,164.24a6,6,0,0,1-8.48-8.48l80-80a6,6,0,0,1,8.48,0l80,80A6,6,0,0,1,212.24,164.24Z"/>`],[`regular`,a`<path d="M213.66,165.66a8,8,0,0,1-11.32,0L128,91.31,53.66,165.66a8,8,0,0,1-11.32-11.32l80-80a8,8,0,0,1,11.32,0l80,80A8,8,0,0,1,213.66,165.66Z"/>`],[`bold`,a`<path d="M216.49,168.49a12,12,0,0,1-17,0L128,97,56.49,168.49a12,12,0,0,1-17-17l80-80a12,12,0,0,1,17,0l80,80A12,12,0,0,1,216.49,168.49Z"/>`],[`fill`,a`<path d="M215.39,163.06A8,8,0,0,1,208,168H48a8,8,0,0,1-5.66-13.66l80-80a8,8,0,0,1,11.32,0l80,80A8,8,0,0,1,215.39,163.06Z"/>`],[`duotone`,a`<path d="M208,160H48l80-80Z" opacity="0.2"/><path d="M213.66,154.34l-80-80a8,8,0,0,0-11.32,0l-80,80A8,8,0,0,0,48,168H208a8,8,0,0,0,5.66-13.66ZM67.31,152,128,91.31,188.69,152Z"/>`]]),l.styles=o`
    :host {
      display: contents;
    }
  `,c([t({type:String,reflect:!0})],l.prototype,`size`,2),c([t({type:String,reflect:!0})],l.prototype,`weight`,2),c([t({type:String,reflect:!0})],l.prototype,`color`,2),c([t({type:Boolean,reflect:!0})],l.prototype,`mirrored`,2),l=c([n(`ph-caret-up`)],l);export{l as PhCaretUp};