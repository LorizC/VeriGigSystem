import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./check-iRIQZVvA.js";import{t as i}from"./copy-Bnjd4P4t.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";var e=t(),a=o(n(),1),c=s.button`
  display: flex;
  align-items: center;
  justify-content: end;
  gap: 0.5rem;

  && {
    color: var(--privy-color-foreground);
    font-weight: 500;
  }

  svg {
    width: 0.875rem;
    height: 0.875rem;
  }
`,l=s.span`
  display: flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.875rem;
  color: var(--privy-color-foreground-2);
`,u=s(r)`
  color: var(--privy-color-icon-success);
  flex-shrink: 0;
`,d=s(i)`
  color: var(--privy-color-icon-muted);
  flex-shrink: 0;
`;function f({children:o,iconOnly:n,value:t,hideCopyIcon:r,onCopy:i,iconSize:s=14,...f}){let[p,m]=a.useState(!1);return e.jsxs(c,{...f,onClick:()=>{navigator.clipboard.writeText(t||(typeof o==`string`?o:``)).then((()=>i?.())).catch(console.error),m(!0),setTimeout((()=>m(!1)),1500)},children:[o,` `,p?e.jsxs(l,{children:[e.jsx(u,{size:s}),` `,!n&&`Copied`]}):!r&&e.jsx(d,{size:s})]})}var p=({value:o,includeChildren:n,children:t,...r})=>{let[i,s]=a.useState(!1),f=()=>{navigator.clipboard.writeText(o).catch(console.error),s(!0),setTimeout((()=>s(!1)),1500)};return e.jsxs(e.Fragment,{children:[n?e.jsx(c,{...r,onClick:f,children:t}):e.jsx(e.Fragment,{children:t}),e.jsx(c,{...r,onClick:f,children:i?e.jsx(l,{children:e.jsx(u,{})}):e.jsx(d,{})})]})};export{f as n,p as t};