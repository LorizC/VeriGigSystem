import{t}from"./jsx-runtime-ClzDbNfR.js";import{s as e}from"./Loader-UAZqxsnw-BeODusvQ.js";var n=t(),r=({title:t,description:e,children:r,...i})=>n.jsx(a,{...i,children:n.jsxs(n.Fragment,{children:[n.jsx(`h3`,{children:t}),typeof e==`string`?n.jsx(`p`,{children:e}):e,r]})});e(r)`
  margin-bottom: 24px;
`;var i=({title:t,description:e,icon:r,children:i,...a})=>n.jsxs(o,{...a,children:[r||null,n.jsx(`h3`,{children:t}),e&&typeof e==`string`?n.jsx(`p`,{children:e}):e,i]}),a=e.div`
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: flex-start;
  text-align: left;
  gap: 8px;
  width: 100%;
  margin-bottom: 24px;

  && h3 {
    font-size: 17px;
    color: var(--privy-color-foreground);
  }

  /* Sugar assuming children are paragraphs. Otherwise, handling styling on your own */
  && p {
    color: var(--privy-color-foreground-2);
    font-size: 14px;
  }
`,o=e(a)`
  align-items: center;
  text-align: center;
  gap: 16px;

  h3 {
    margin-bottom: 24px;
  }
`;export{i as n,r as t};