import{t}from"./jsx-runtime-ClzDbNfR.js";import{s as e}from"./Loader-UAZqxsnw-BeODusvQ.js";var n=t(),r=({data:t})=>{let e=t=>typeof t==`object`&&t?n.jsx(a,{children:Object.entries(t).map((([t,r])=>n.jsxs(`li`,{children:[n.jsxs(`strong`,{children:[t,`:`]}),` `,e(r)]},t)))}):n.jsx(`span`,{children:String(t)});return n.jsx(`div`,{children:e(t)})},i=e.div`
  margin-top: 1.5rem;
  background-color: var(--privy-color-background-2);
  border-radius: var(--privy-border-radius-md);
  padding: 12px;
  text-align: left;
  max-height: 310px;
  overflow: scroll;
  white-space: pre-wrap;
  width: 100%;
  font-size: 0.875rem;
  font-weight: 400;
  color: var(--privy-color-foreground);
  line-height: 1.5;

  /* hide the scrollbars */
  -ms-overflow-style: none; /* Internet Explorer 10+ */
  scrollbar-width: none; /* Firefox */

  &::-webkit-scrollbar {
    display: none; /* Safari and Chrome */
  }
`,a=e.ul`
  margin-left: 12px !important;
  white-space: nowrap;

  &:first-child {
    margin-left: 0 !important;
  }

  strong {
    font-weight: 500 !important;
  }
`,o=({data:t,className:e})=>n.jsx(i,{className:e,children:n.jsx(r,{data:t})});export{i as n,o as t};