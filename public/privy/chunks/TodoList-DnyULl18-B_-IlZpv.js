import{o}from"./rolldown-runtime-CeLK2vOq.js";import{n,t}from"./jsx-runtime-ClzDbNfR.js";import{t as r}from"./x-CXk2irzK.js";import{t as i}from"./check-iRIQZVvA.js";import{s}from"./Loader-UAZqxsnw-BeODusvQ.js";var e=t(),a=o(n(),1),c=s.div`
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 10px; /* 10px gap between items */
  padding-left: 8px; /* 8px indentation container */
`;s.div`
  &&& {
    margin-left: 6px; /* Center the line under the checkbox (12px/2) */
    border-left: 2px solid var(--privy-color-foreground-4);
    height: 10px; /* 10px H padding between paragraphs */
    margin-top: 0;
    margin-bottom: 0;
  }
`;var l=({children:o,variant:n=`default`,icon:t})=>{let s=()=>{switch(n){case`success`:return`var(--privy-color-icon-success)`;case`error`:return`var(--privy-color-icon-error)`;default:return`var(--privy-color-icon-muted)`}};return e.jsxs(d,{children:[e.jsx(u,{$variant:n,"data-variant":n,children:(()=>{if(t)return a.isValidElement(t)?a.cloneElement(t,{stroke:s(),strokeWidth:2}):t;switch(n){case`success`:default:return e.jsx(i,{size:12,stroke:s(),strokeWidth:3});case`error`:return e.jsx(r,{size:12,stroke:s(),strokeWidth:3})}})()}),o]})},u=s.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background-color: ${({$variant:o})=>{switch(o){case`success`:return`var(--privy-color-success-bg)`;case`error`:return`var(--privy-color-error-bg)`;default:return`var(--privy-color-background-2)`}}};
  flex-shrink: 0;
`,d=s.div`
  display: flex;
  justify-content: flex-start;
  align-items: flex-start; /* Align all elements to the top */
  text-align: left;
  gap: 8px;

  && {
    a {
      color: var(--privy-color-accent);
    }
  }
`;export{l as n,c as t};