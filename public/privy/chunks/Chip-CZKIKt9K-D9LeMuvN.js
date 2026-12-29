import{t}from"./jsx-runtime-ClzDbNfR.js";import{c as e,o,s}from"./Loader-UAZqxsnw-BeODusvQ.js";import{n}from"./LoadingSkeleton-BMsgO5PV-DEEeeFSz.js";var a=t(),i=({children:t,color:e,isLoading:o,isPulsing:s,...n})=>a.jsx(r,{$color:e,$isLoading:o,$isPulsing:s,...n,children:t}),r=s.span`
  padding: 0.25rem;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1rem; /* 150% */
  border-radius: var(--privy-border-radius-xs);
  display: flex;
  align-items: center;
  ${t=>{let s,n;t.$color===`green`&&(s=`var(--privy-color-success-dark)`,n=`var(--privy-color-success-light)`),t.$color===`red`&&(s=`var(--privy-color-error)`,n=`var(--privy-color-error-light)`),t.$color===`gray`&&(s=`var(--privy-color-foreground-2)`,n=`var(--privy-color-background-2)`);let a=o`
      from, to {
        background-color: ${n};
      }

      50% {
        background-color: rgba(${n}, 0.8);
      }
    `;return e`
      color: ${s};
      background-color: ${n};
      ${t.$isPulsing&&e`
        animation: ${a} 3s linear infinite;
      `};
    `}}

  ${n}
`;export{i as t};