import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./check-iRIQZVvA.js";import{t as i}from"./copy-Bnjd4P4t.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{o as e}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";import{t as a}from"./ErrorMessage-D8VaAP5m-C5zEpltU.js";import{t as c}from"./LabelXs-oqZNqbm_-hpHYcYnL.js";import{t as l}from"./Address-TaaqlHC--B64oJUNK.js";import{t as u}from"./shared-FM0rljBt-BBRdwAD-.js";var d=t(),f=o(n(),1),p=s(u)`
  && {
    padding: 0.75rem;
    height: 56px;
  }
`,m=s.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
`,h=s.div`
  display: flex;
  flex-direction: column;
  gap: 0;
`,g=s.div`
  font-size: 12px;
  line-height: 1rem;
  color: var(--privy-color-foreground-3);
`,_=s(c)`
  text-align: left;
  margin-bottom: 0.5rem;
`,v=s(a)`
  margin-top: 0.25rem;
`,y=s(e)`
  && {
    gap: 0.375rem;
    font-size: 14px;
  }
`,b=({errMsg:o,balance:n,address:t,className:s,title:e,showCopyButton:a=!1})=>{let[c,u]=f.useState(!1);return f.useEffect((()=>{if(c){let o=setTimeout((()=>u(!1)),3e3);return()=>clearTimeout(o)}}),[c]),d.jsxs(`div`,{children:[e&&d.jsx(_,{children:e}),d.jsx(p,{className:s,$state:o?`error`:void 0,children:d.jsxs(m,{children:[d.jsxs(h,{children:[d.jsx(l,{address:t,showCopyIcon:!1}),n!==void 0&&d.jsx(g,{children:n})]}),a&&d.jsx(y,{onClick:function(o){o.stopPropagation(),navigator.clipboard.writeText(t).then((()=>u(!0))).catch(console.error)},size:`sm`,children:d.jsxs(d.Fragment,c?{children:[`Copied`,d.jsx(r,{size:14})]}:{children:[`Copy`,d.jsx(i,{size:14})]})})]})}),o&&d.jsx(v,{children:o})]})};export{b as t};