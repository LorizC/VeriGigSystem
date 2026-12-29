import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./check-iRIQZVvA.js";import{t as i}from"./copy-Bnjd4P4t.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{d}from"./prepareFundingModalData-B1p23j6y-DyytFuMS.js";import{o as a}from"./ModalHeader-DKqCtraU-Bn8fFGPj.js";var c=t(),l=o(n(),1),u=({address:o,showCopyIcon:n,url:t,className:s})=>{let[u,m]=l.useState(!1);function h(n){n.stopPropagation(),navigator.clipboard.writeText(o).then((()=>m(!0))).catch(console.error)}return l.useEffect((()=>{if(u){let o=setTimeout((()=>m(!1)),3e3);return()=>clearTimeout(o)}}),[u]),c.jsxs(e,t?{children:[c.jsx(p,{title:o,className:s,href:`${t}/address/${o}`,target:`_blank`,children:d(o)}),n&&c.jsx(a,{onClick:h,size:`sm`,style:{gap:`0.375rem`},children:c.jsxs(c.Fragment,u?{children:[`Copied`,c.jsx(r,{size:16})]}:{children:[`Copy`,c.jsx(i,{size:16})]})})]}:{children:[c.jsx(f,{title:o,className:s,children:d(o)}),n&&c.jsx(a,{onClick:h,size:`sm`,style:{gap:`0.375rem`,fontSize:`14px`},children:c.jsxs(c.Fragment,u?{children:[`Copied`,c.jsx(r,{size:14})]}:{children:[`Copy`,c.jsx(i,{size:14})]})})]})},e=s.span`
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
`,f=s.span`
  font-size: 14px;
  font-weight: 500;
  color: var(--privy-color-foreground);
`,p=s.a`
  font-size: 14px;
  color: var(--privy-color-foreground);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;export{u as t};